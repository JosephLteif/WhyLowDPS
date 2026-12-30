'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import type { NodeSelection } from '../lib/talentDecode';
import {
  decodeHeader,
  decodeNodes,
  decodeNodeSelections,
  isOutdatedTalentString,
} from '../lib/talentDecode';
import { encodeTalentString } from '../lib/talentEncode';
import {
  canDeselectNode,
  canSelectNode,
  CLASS_POINTS,
  cycleChoice,
  decrementNode,
  getActiveSubTreeId,
  getPointsSpent,
  HERO_POINTS,
  SPEC_POINTS,
  toggleNode,
} from '../lib/talentRules';
import type { TalentNode, TalentTreeData } from '../lib/useTalentTree';
import { useTalentTree } from '../lib/useTalentTree';
import { useWowheadTooltips } from '../lib/useWowheadTooltips';
import { useSpellIcons } from '../lib/useWowheadIcons';
import { specTalentArtUrl } from '../lib/spec-artwork';

interface TalentTreeProps {
  talentString?: string;
  editable?: boolean;
  specId?: number;
  onTalentStringChange?: (s: string) => void;
  /** Render as a tiny inline preview — no card, no labels, no tooltips */
  mini?: boolean;
  /** Skip card wrapper (when rendered inside another card) */
  bare?: boolean;
}

// Node dimensions in SVG units (posX/posY use ~600 unit spacing)
const NODE_SIZE = 460;
const ICON_SIZE = 432;
// Room around the outer nodes for their border, the "can pick" ring and the rank badge.
const PADDING_X = 60;
const PADDING_Y = 110;
// Hero trees are only three nodes wide, but their name and picker need more space than that.
const MIN_VIEW_WIDTH = 2600;
// Larger icons make the trees dominate the page on big windows.
const MAX_SCALE = 37 / ICON_SIZE;
// How far the trees may spread out, compared with standing right next to each other.
const TREE_SPREAD = 1.3;
// Game icons have a dark bevel around them. Drawing them larger than their clip shape cuts it off.
const ICON_IMAGE_SIZE = ICON_SIZE * 1.12;

const GOLD = '#D4A843';
const DIM = 'rgba(255,255,255,0.15)';
const DIM_ICON = 0.4;

function talentIconUrl(icon?: string): string {
  if (!icon) return '';
  const normalized = icon.replace(/\.(jpg|jpeg|png|webp)$/i, '').toLowerCase();
  return `https://wow.zamimg.com/images/wow/icons/large/${normalized}.jpg`;
}

function talentIconUrlFromSpellIconName(iconName?: string): string {
  if (!iconName) return '';
  const normalized = iconName.replace(/\.(jpg|jpeg|png|webp)$/i, '').toLowerCase();
  return `https://wow.zamimg.com/images/wow/icons/large/${normalized}.jpg`;
}

function resolveTalentIconUrl(
  iconToken: string | undefined,
  spellId: number | undefined,
  spellIcons: Map<number, string>
): string {
  const bySpell = spellId ? talentIconUrlFromSpellIconName(spellIcons.get(spellId)) : '';
  if (bySpell) return bySpell;
  return talentIconUrl(iconToken);
}

/** The area a tree needs, in node position units, and its centre. */
function getViewSize(nodes: TalentNode[]) {
  const xs = nodes.map((node) => node.posX);
  const ys = nodes.map((node) => node.posY);
  if (nodes.length === 0) return { centerX: 0, centerY: 0, width: 1, height: 1 };
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  return {
    centerX: (minX + maxX) / 2,
    centerY: (minY + maxY) / 2,
    width: Math.max(maxX - minX + NODE_SIZE + PADDING_X * 2, MIN_VIEW_WIDTH),
    height: maxY - minY + NODE_SIZE + PADDING_Y * 2,
  };
}

function filterRenderableNodes(
  nodes: TalentNode[],
  selections: Map<number, NodeSelection>
): TalentNode[] {
  return nodes.filter((node) => {
    const hasIcon = node.entries.some((entry) => !!entry?.icon);
    const isSelected = selections.has(node.id);
    return hasIcon || isSelected;
  });
}

export default function TalentTree({
  talentString,
  editable,
  specId: specIdProp,
  onTalentStringChange,
  mini,
  bare,
}: TalentTreeProps) {
  const header = useMemo(() => {
    if (!talentString) return null;
    try {
      return decodeHeader(talentString);
    } catch {
      return null;
    }
  }, [talentString]);

  const resolvedSpecId = specIdProp ?? header?.specId ?? null;
  const tree = useTalentTree(resolvedSpecId);

  const decodeMeta = useMemo(() => {
    if (!header || !tree) return null;
    const orderedIds = tree.fullNodeOrder;
    if (!orderedIds) return null;

    const localNodes = [
      ...tree.classNodes,
      ...tree.specNodes,
      ...tree.heroNodes,
      ...(tree.subTreeNodes ?? []),
    ];
    const localMap = new Map(localNodes.map((n) => [n.id, n.maxRanks ?? 1]));
    const maxRanks = new Map(
      orderedIds.map((id) => [id, tree.fullNodeMaxRanks?.[id] ?? localMap.get(id) ?? 1])
    );

    return { orderedIds, maxRanks };
  }, [header, tree]);

  const isOutdatedBuild = useMemo(
    () => Boolean(talentString && header && tree && isOutdatedTalentString(talentString, tree)),
    [header, talentString, tree]
  );

  // Decode selections from the (stable) talent string.
  // fullNodeOrder covers ALL nodes across all specs of the class.
  // fullNodeMaxRanks (from the backend) provides maxRanks for every node
  // including nodes from other specs. Without it, bit positions misalign
  // because the decoder can't determine the correct bit width for each node.
  const decodedFromString = useMemo(() => {
    if (!header || !tree || !decodeMeta) return null;
    const decoded = decodeNodes(
      header.bits,
      header.offset,
      decodeMeta.orderedIds,
      decodeMeta.maxRanks
    );

    // Auto-grant freeNode talents that the game grants implicitly.
    // Some export strings omit free entry nodes — grant ALL of them
    // (including both hero subtree entries, matching Raidbots behavior).
    for (const node of [...tree.classNodes, ...tree.specNodes, ...tree.heroNodes]) {
      if (node.freeNode && !decoded.has(node.id)) {
        decoded.set(node.id, { ranks: node.maxRanks, choiceIndex: -1 });
      }
    }

    return decoded;
  }, [header, tree, decodeMeta]);

  const purchasedFromString = useMemo(() => {
    if (!header || !decodeMeta || editable) return null;
    return decodeNodeSelections(
      header.bits,
      header.offset,
      decodeMeta.orderedIds,
      decodeMeta.maxRanks
    );
  }, [header, decodeMeta, editable]);

  // Editable state — initialized from decoded string once
  const [editSelections, setEditSelections] = useState<Map<number, NodeSelection>>(new Map());
  const [openChoiceNodeId, setOpenChoiceNodeId] = useState<number | null>(null);
  const didInit = useRef(false);

  useEffect(() => {
    if (editable && decodedFromString && !didInit.current) {
      setEditSelections(decodedFromString);
      didInit.current = true;
    }
  }, [editable, decodedFromString]);

  const selections = editable ? editSelections : decodedFromString;

  // Node map for rules engine (includes subTreeNodes for encoding)
  const nodeMap = useMemo(() => {
    if (!tree) return new Map<number, TalentNode>();
    const allNodes: TalentNode[] = [
      ...tree.classNodes,
      ...tree.specNodes,
      ...tree.heroNodes,
      ...((tree.subTreeNodes ?? []) as unknown as TalentNode[]),
    ];
    return new Map(allNodes.map((n) => [n.id, n]));
  }, [tree]);

  // Track a pending emit — encode and notify parent after render, not during
  const pendingEmit = useRef<Map<number, NodeSelection> | null>(null);
  useEffect(() => {
    if (!pendingEmit.current || !tree || !resolvedSpecId || !onTalentStringChange) return;
    const encoded = encodeTalentString(pendingEmit.current, tree, resolvedSpecId, header?.version);
    pendingEmit.current = null;
    onTalentStringChange(encoded);
  });

  const handleNodeClick = useCallback(
    (nodeId: number) => {
      if (!editable || !tree) return;
      setOpenChoiceNodeId(null);
      setEditSelections((prev) => {
        const next = toggleNode(nodeId, prev, tree, nodeMap);
        if (next !== prev) pendingEmit.current = next;
        return next;
      });
    },
    [editable, tree, nodeMap]
  );

  const handleNodeRightClick = useCallback(
    (nodeId: number) => {
      if (!editable || !tree) return;
      setOpenChoiceNodeId(null);
      setEditSelections((prev) => {
        const next = decrementNode(nodeId, prev, tree, nodeMap);
        if (next !== prev) pendingEmit.current = next;
        return next;
      });
    },
    [editable, tree, nodeMap]
  );

  const handleChoiceCycle = useCallback(
    (nodeId: number) => {
      if (!editable) return;
      setEditSelections((prev) => {
        const next = cycleChoice(nodeId, prev, nodeMap);
        if (next !== prev) pendingEmit.current = next;
        return next;
      });
    },
    [editable, nodeMap]
  );

  const handleChoiceSelect = useCallback(
    (nodeId: number, choiceIndex: number) => {
      if (!editable || !tree) return;
      const node = nodeMap.get(nodeId);
      if (
        !node ||
        node.type !== 'choice' ||
        choiceIndex < 0 ||
        choiceIndex >= node.entries.length
      ) {
        return;
      }
      setEditSelections((prev) => {
        const current = prev.get(nodeId);
        if (!current && !canSelectNode(nodeId, prev, tree, nodeMap)) return prev;
        const next = new Map(prev);
        next.set(nodeId, {
          ranks: current?.ranks ?? (node.freeNode ? node.maxRanks : 1),
          choiceIndex,
        });
        pendingEmit.current = next;
        return next;
      });
      setOpenChoiceNodeId(null);
    },
    [editable, tree, nodeMap]
  );

  const handleChoiceOpen = useCallback(
    (nodeId: number) => {
      if (!editable) return;
      setOpenChoiceNodeId((current) => (current === nodeId ? null : nodeId));
    },
    [editable]
  );

  useWowheadTooltips([selections, openChoiceNodeId]);

  const treeSpellIds = useMemo(() => {
    if (!tree) return [] as number[];
    const ids = new Set<number>();
    for (const node of [...tree.classNodes, ...tree.specNodes, ...tree.heroNodes]) {
      for (const entry of node.entries) {
        const sid = Number(entry?.spellId || 0);
        if (Number.isFinite(sid) && sid > 0) ids.add(sid);
      }
    }
    return Array.from(ids);
  }, [tree]);
  const spellIcons = useSpellIcons(treeSpellIds);

  if (!tree || !selections) {
    if (!talentString && !specIdProp) return null;
    if (mini) return null;
    return (
      <div className="card flex items-center justify-center p-5">
        <div className="border-t-gold h-6 w-6 animate-spin rounded-full border-2 border-zinc-800" />
      </div>
    );
  }

  const selectedSubTreeId = getActiveSubTreeId(selections, tree);
  const heroSubTreeControllers = (tree.subTreeNodes ?? []).filter(
    (node) => node.entries.length > 1
  );
  const heroSubTreeOptions = (() => {
    const out: { nodeId: number; entryIndex: number; label: string; traitSubTreeId?: number }[] =
      [];
    for (const controller of heroSubTreeControllers) {
      controller.entries.forEach((entry, entryIndex) => {
        out.push({
          nodeId: controller.id,
          entryIndex,
          label: entry.name || `Hero Tree ${entryIndex + 1}`,
          traitSubTreeId: entry.traitSubTreeId,
        });
      });
    }
    return out;
  })();
  const selectedHeroSubTreeKey = (() => {
    for (const option of heroSubTreeOptions) {
      const sel = selections.get(option.nodeId);
      if (sel && sel.choiceIndex === option.entryIndex) {
        return `${option.nodeId}:${option.entryIndex}`;
      }
    }
    return '';
  })();

  const handleHeroTreeChange = (value: string) => {
    if (!editable || !tree) return;
    const [nodeIdRaw, entryIndexRaw] = value.split(':');
    const nodeId = Number(nodeIdRaw);
    const entryIndex = Number(entryIndexRaw);
    if (!Number.isFinite(nodeId) || !Number.isFinite(entryIndex)) return;
    const controller = heroSubTreeControllers.find((node) => node.id === nodeId);
    if (!controller || entryIndex < 0 || entryIndex >= controller.entries.length) return;
    const targetTraitSubTreeId = controller.entries[entryIndex]?.traitSubTreeId;

    setEditSelections((prev) => {
      const next = new Map(prev);
      next.set(controller.id, {
        ranks: Math.max(1, controller.maxRanks || 1),
        choiceIndex: entryIndex,
      });
      for (const heroNode of tree.heroNodes) {
        if (!heroNode.subTreeId || heroNode.subTreeId === targetTraitSubTreeId) continue;
        next.delete(heroNode.id);
      }
      pendingEmit.current = next;
      return next;
    });
  };

  const activeHeroNodes = selectedSubTreeId
    ? tree.heroNodes.filter((n) => n.subTreeId === selectedSubTreeId)
    : [];
  const sharedHeroNodes = tree.heroNodes.filter((n) => !n.subTreeId);
  const visibleHeroNodes = [...activeHeroNodes, ...sharedHeroNodes];

  const classNodesForRender = filterRenderableNodes(tree.classNodes, selections);
  const specNodesForRender = filterRenderableNodes(tree.specNodes, selections);
  const heroNodesForRender = filterRenderableNodes(visibleHeroNodes, selections);

  const selectedSubTree = tree.subTreeNodes
    ?.flatMap((st) => st.entries)
    .find((e) => e.traitSubTreeId === selectedSubTreeId);

  const classNodeIds = new Set(tree.classNodes.map((n) => n.id));
  const specNodeIds = new Set(tree.specNodes.map((n) => n.id));
  const heroNodeIds = new Set(tree.heroNodes.map((n) => n.id));

  let purchasedSpent: { classPoints: number; specPoints: number; heroPoints: number } | null = null;
  if (purchasedFromString) {
    let classPoints = 0;
    let specPoints = 0;
    let heroPoints = 0;

    for (const [nodeId, state] of purchasedFromString) {
      if (!state.purchased) continue;
      if (classNodeIds.has(nodeId)) classPoints += state.ranks;
      else if (specNodeIds.has(nodeId)) specPoints += state.ranks;
      else if (heroNodeIds.has(nodeId)) heroPoints += state.ranks;
    }

    purchasedSpent = { classPoints, specPoints, heroPoints };
  }

  const classSpent = purchasedSpent?.classPoints ?? getPointsSpent(selections, tree.classNodes);
  const specSpent = purchasedSpent?.specPoints ?? getPointsSpent(selections, tree.specNodes);
  const heroSpent = purchasedSpent?.heroPoints ?? getPointsSpent(selections, tree.heroNodes);

  const allNodesArr = [...classNodesForRender, ...specNodesForRender, ...heroNodesForRender];

  const groups = [classNodesForRender, specNodesForRender, heroNodesForRender].filter(
    (g) => g.length > 0
  );
  // Every tree is drawn to the same height, so icons are the same size in all three.
  const viewHeight = Math.max(...groups.map((group) => getViewSize(group).height), 1);
  const widestView = Math.max(...groups.map((group) => getViewSize(group).width), 1);
  const totalWidth = groups.reduce((sum, group) => sum + getViewSize(group).width, 0);

  if (mini) {
    return (
      <div className="flex h-full w-full items-stretch gap-0.5">
        <div className="min-w-0 flex-[2]">
          <MiniTreeSvg nodes={classNodesForRender} selections={selections} allNodes={allNodesArr} />
        </div>
        {heroNodesForRender.length > 0 && (
          <div className="h-[45%] min-w-0 flex-1 self-center">
            <MiniTreeSvg
              nodes={heroNodesForRender}
              selections={selections}
              allNodes={allNodesArr}
            />
          </div>
        )}
        <div className="min-w-0 flex-[2]">
          <MiniTreeSvg nodes={specNodesForRender} selections={selections} allNodes={allNodesArr} />
        </div>
      </div>
    );
  }

  return (
    <div
      className={`relative isolate space-y-3 ${bare ? 'bg-surface rounded-lg px-2 py-3' : 'card p-4'}`}
    >
      <SharpenFilter />
      <SpecArt key={tree.specId} url={specTalentArtUrl(tree.className, tree.specName)} />
      {!bare && <p className="section-title">Talents</p>}
      {isOutdatedBuild && (
        <p
          role="status"
          className="rounded-md border border-amber-400/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-200"
        >
          This build was made for a different version of the talent tree, so the talents shown here
          may be wrong. Export it again from the game.
        </p>
      )}
      <div
        className="mx-auto flex flex-col gap-6 lg:max-w-[var(--trees-width)] lg:flex-row lg:gap-4"
        style={
          {
            '--trees-width': `${Math.round(totalWidth * MAX_SCALE * TREE_SPREAD)}px`,
          } as CSSProperties
        }
      >
        <TreeSection
          label={tree.className}
          nodes={classNodesForRender}
          selections={selections}
          allNodes={allNodesArr}
          editable={editable}
          tree={tree}
          nodeMap={nodeMap}
          onNodeClick={handleNodeClick}
          onNodeRightClick={handleNodeRightClick}
          onChoiceCycle={handleChoiceCycle}
          onChoiceSelect={handleChoiceSelect}
          onChoiceOpen={handleChoiceOpen}
          openChoiceNodeId={openChoiceNodeId}
          spellIcons={spellIcons}
          pointsSpent={classSpent}
          pointsTotal={CLASS_POINTS}
          viewHeight={viewHeight}
          widestView={widestView}
        />
        {heroNodesForRender.length > 0 && (
          <>
            <TreeSection
              label={selectedSubTree?.name ?? 'Hero'}
              nodes={heroNodesForRender}
              selections={selections}
              allNodes={allNodesArr}
              editable={editable}
              tree={tree}
              nodeMap={nodeMap}
              onNodeClick={handleNodeClick}
              onNodeRightClick={handleNodeRightClick}
              onChoiceCycle={handleChoiceCycle}
              onChoiceSelect={handleChoiceSelect}
              onChoiceOpen={handleChoiceOpen}
              openChoiceNodeId={openChoiceNodeId}
              spellIcons={spellIcons}
              heroTreeOptions={editable ? heroSubTreeOptions : undefined}
              selectedHeroTreeKey={
                selectedHeroSubTreeKey ||
                `${heroSubTreeOptions[0]?.nodeId}:${heroSubTreeOptions[0]?.entryIndex}`
              }
              onHeroTreeChange={handleHeroTreeChange}
              pointsSpent={heroSpent}
              pointsTotal={HERO_POINTS}
              viewHeight={viewHeight}
              widestView={widestView}
            />
          </>
        )}
        <TreeSection
          label={tree.specName}
          nodes={specNodesForRender}
          selections={selections}
          allNodes={allNodesArr}
          editable={editable}
          tree={tree}
          nodeMap={nodeMap}
          onNodeClick={handleNodeClick}
          onNodeRightClick={handleNodeRightClick}
          onChoiceCycle={handleChoiceCycle}
          onChoiceSelect={handleChoiceSelect}
          onChoiceOpen={handleChoiceOpen}
          openChoiceNodeId={openChoiceNodeId}
          spellIcons={spellIcons}
          pointsSpent={specSpent}
          pointsTotal={SPEC_POINTS}
          viewHeight={viewHeight}
          widestView={widestView}
        />
      </div>
    </div>
  );
}

const SHARPEN_ID = 'talent-icon-sharpen';

/** Browsers blur images when they shrink them. This brings back the detail of the small icons. */
function SharpenFilter() {
  return (
    <svg aria-hidden="true" width="0" height="0" className="absolute">
      <filter id={SHARPEN_ID} x="0" y="0" width="1" height="1" colorInterpolationFilters="sRGB">
        <feConvolveMatrix
          order="3"
          kernelMatrix="0 -0.1 0 -0.1 1.4 -0.1 0 -0.1 0"
          edgeMode="duplicate"
          preserveAlpha="true"
        />
      </filter>
    </svg>
  );
}

/** Blended with `lighten`, so the art can never make the card darker than it is. */
function SpecArt({ url }: { url: string }) {
  const [failed, setFailed] = useState(false);
  if (failed) return null;
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 -z-10 overflow-hidden rounded-[inherit] mix-blend-lighten"
    >
      <img
        src={url}
        alt=""
        onError={() => setFailed(true)}
        className="h-[420px] w-full object-cover object-right-top opacity-50 lg:h-full"
        style={{
          maskImage:
            'linear-gradient(to bottom, black 65%, transparent), linear-gradient(to right, transparent, black 12%)',
          maskComposite: 'intersect',
        }}
      />
    </div>
  );
}

interface TreeSectionProps {
  label: string;
  nodes: TalentNode[];
  selections: Map<number, NodeSelection>;
  allNodes: TalentNode[];
  editable?: boolean;
  tree?: TalentTreeData;
  nodeMap?: Map<number, TalentNode>;
  onNodeClick?: (nodeId: number) => void;
  onNodeRightClick?: (nodeId: number) => void;
  onChoiceCycle?: (nodeId: number) => void;
  onChoiceSelect?: (nodeId: number, choiceIndex: number) => void;
  onChoiceOpen?: (nodeId: number) => void;
  openChoiceNodeId?: number | null;
  spellIcons: Map<number, string>;
  heroTreeOptions?: {
    nodeId: number;
    entryIndex: number;
    label: string;
    traitSubTreeId?: number;
  }[];
  selectedHeroTreeKey?: string;
  onHeroTreeChange?: (value: string) => void;
  pointsSpent?: number;
  pointsTotal?: number;
  viewHeight: number;
  widestView: number;
}

function TreeSection({
  label,
  nodes,
  selections,
  allNodes,
  editable,
  tree,
  nodeMap,
  onNodeClick,
  onNodeRightClick,
  onChoiceCycle,
  onChoiceSelect,
  onChoiceOpen,
  openChoiceNodeId,
  spellIcons,
  heroTreeOptions,
  selectedHeroTreeKey,
  onHeroTreeChange,
  pointsSpent,
  pointsTotal,
  viewHeight,
  widestView,
}: TreeSectionProps) {
  const nodeById = useMemo(() => new Map(allNodes.map((n) => [n.id, n])), [allNodes]);

  const openChoiceNode = useMemo(
    () => nodes.find((node) => node.id === openChoiceNodeId),
    [nodes, openChoiceNodeId]
  );
  const { centerX, centerY, width: viewWidth } = useMemo(() => getViewSize(nodes), [nodes]);

  const sectionNodeIds = useMemo(() => new Set(nodes.map((n) => n.id)), [nodes]);

  return (
    <div
      className="relative mx-auto w-[var(--tree-share)] min-w-0 lg:mx-0 lg:w-auto lg:shrink lg:grow-[var(--tree-width)] lg:basis-0"
      style={
        {
          '--tree-width': viewWidth,
          '--tree-share': `${(viewWidth / widestView) * 100}%`,
        } as CSSProperties
      }
    >
      <h3 className="mb-2 text-center text-sm font-semibold text-white">
        {label}
        {typeof pointsSpent === 'number' && typeof pointsTotal === 'number' && (
          <span className="ml-2 font-medium whitespace-nowrap text-zinc-300 tabular-nums">
            {pointsSpent} of {pointsTotal}
          </span>
        )}
      </h3>
      {heroTreeOptions && heroTreeOptions.length > 1 && onHeroTreeChange && (
        <div className="mb-2 flex justify-center">
          <div className="flex flex-wrap items-center justify-center gap-1">
            {heroTreeOptions.map((option) => {
              const key = `${option.nodeId}:${option.entryIndex}`;
              const active = selectedHeroTreeKey === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => onHeroTreeChange(key)}
                  className={`text-2xs rounded-lg px-2.5 py-1 font-bold transition-colors ${
                    active
                      ? 'bg-gold/20 text-gold ring-gold/50 ring-1 ring-inset'
                      : 'text-zinc-300 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  {option.label}
                </button>
              );
            })}
          </div>
        </div>
      )}
      <svg
        viewBox={`${centerX - viewWidth / 2} ${centerY - viewHeight / 2} ${viewWidth} ${viewHeight}`}
        className="w-full"
        // Fits the window so the whole tree is visible at once, but never too small to read.
        style={{
          maxHeight: `max(460px, min(100dvh - 210px, ${Math.round(viewHeight * MAX_SCALE)}px))`,
        }}
        preserveAspectRatio="xMidYMid meet"
        onContextMenu={editable ? (e) => e.preventDefault() : undefined}
      >
        {/* Connections */}
        {nodes.map((node) =>
          node.next
            .filter((targetId) => sectionNodeIds.has(targetId))
            .map((targetId) => {
              const target = nodeById.get(targetId);
              if (!target) return null;
              const sourceSelected = selections.has(node.id);
              const targetSelected = selections.has(targetId);
              const active = sourceSelected && targetSelected;
              return (
                <line
                  key={`${node.id}-${targetId}`}
                  x1={node.posX}
                  y1={node.posY}
                  x2={target.posX}
                  y2={target.posY}
                  stroke={active ? GOLD : DIM}
                  strokeWidth={active ? 22 : 12}
                  strokeLinecap="round"
                />
              );
            })
        )}
        {/* Nodes */}
        {nodes.map((node) => {
          const sel = selections.get(node.id);
          const selectable =
            editable && tree && nodeMap ? canSelectNode(node.id, selections, tree, nodeMap) : false;
          const deselectable =
            editable && tree && nodeMap
              ? canDeselectNode(node.id, selections, tree, nodeMap)
              : false;

          return (
            <TalentNodeSvg
              key={node.id}
              node={node}
              spellIcons={spellIcons}
              selection={sel}
              editable={editable}
              selectable={selectable}
              deselectable={deselectable}
              onClick={onNodeClick}
              onRightClick={onNodeRightClick}
              onChoiceCycle={onChoiceCycle}
              onChoiceOpen={onChoiceOpen}
            />
          );
        })}
      </svg>
      {editable && openChoiceNode && openChoiceNode.entries.length > 1 && (
        <div className="pointer-events-none absolute bottom-3 left-1/2 z-20 w-max max-w-[min(90vw,560px)] min-w-full -translate-x-1/2 px-2">
          <div className="pointer-events-auto">
            <div
              className="grid gap-3"
              style={{
                gridTemplateColumns: `repeat(${Math.max(2, openChoiceNode.entries.length)}, minmax(0, 1fr))`,
              }}
            >
              {openChoiceNode.entries.map((choice, index) => {
                const activeChoice = selections.get(openChoiceNode.id)?.choiceIndex === index;
                const choiceIconUrl = resolveTalentIconUrl(choice.icon, choice.spellId, spellIcons);
                return (
                  <a
                    key={`${openChoiceNode.id}-${choice.id}-${index}`}
                    href={choice.spellId ? `https://www.wowhead.com/spell=${choice.spellId}` : '#'}
                    data-wowhead={choice.spellId ? `spell=${choice.spellId}` : undefined}
                    onPointerDownCapture={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                    }}
                    onMouseDownCapture={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                    }}
                    onClick={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      onChoiceSelect?.(openChoiceNode.id, index);
                    }}
                    className={`flex min-w-0 items-center gap-3 rounded-lg border px-3 py-3 text-left transition ${
                      activeChoice
                        ? 'border-gold/80 bg-gold/20 text-zinc-100'
                        : 'bg-surface-2/80 hover:bg-surface-2 border-white/20 text-zinc-200 hover:border-white/40'
                    }`}
                  >
                    {choiceIconUrl ? (
                      <img
                        src={choiceIconUrl}
                        alt=""
                        width={54}
                        height={54}
                        className="h-[54px] w-[54px] rounded-md border border-white/15 object-cover"
                      />
                    ) : (
                      <div className="h-[54px] w-[54px] rounded-md border border-white/15 bg-black/40" />
                    )}
                    <div className="min-w-0">
                      <div className="truncate text-sm font-bold">
                        {choice.name || `Option ${index + 1}`}
                      </div>
                      <div className={`text-2xs ${activeChoice ? 'text-gold' : 'text-zinc-400'}`}>
                        {activeChoice ? 'Selected' : 'Click to choose'}
                      </div>
                    </div>
                  </a>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function TalentNodeSvg({
  node,
  spellIcons,
  selection,
  editable,
  selectable,
  onClick,
  onRightClick,
  onChoiceOpen,
}: {
  node: TalentNode;
  spellIcons: Map<number, string>;
  selection?: NodeSelection;
  editable?: boolean;
  selectable?: boolean;
  deselectable?: boolean;
  onClick?: (nodeId: number) => void;
  onRightClick?: (nodeId: number) => void;
  onChoiceCycle?: (nodeId: number) => void;
  onChoiceOpen?: (nodeId: number) => void;
}) {
  const isSelected = !!selection;
  const isChoice = node.type === 'choice' && node.entries.length > 1;
  const isInteractable = editable && (selectable || isSelected);

  // For choice nodes, pick the selected entry; otherwise use first
  let entry = node.entries[0];
  if (
    isChoice &&
    selection &&
    selection.choiceIndex >= 0 &&
    selection.choiceIndex < node.entries.length
  ) {
    entry = node.entries[selection.choiceIndex];
  }

  const icon = entry?.icon;
  const spellId = entry?.spellId;
  const resolvedIconUrl = resolveTalentIconUrl(icon, spellId, spellIcons);
  const isActive = entry?.type === 'active';
  const half = NODE_SIZE / 2;
  const iconHalf = ICON_SIZE / 2;

  const borderColor = isSelected ? GOLD : editable && selectable ? 'rgba(34,255,112,1)' : '#52525b';
  const borderWidth = isSelected ? 28 : 14;
  // Talents that are not picked lose their colour, so the build stands out.
  const dimmed = !isSelected && !(editable && selectable);

  const handleClick = () => {
    if (!editable) return;
    if (isChoice && (selectable || isSelected)) {
      onChoiceOpen?.(node.id);
    } else {
      onClick?.(node.id);
    }
  };

  const handleRightClick = (e: React.MouseEvent) => {
    if (!editable) return;
    e.preventDefault();
    onRightClick?.(node.id);
  };

  return (
    <g
      className={isInteractable ? 'cursor-pointer' : ''}
      data-wowhead={spellId ? `spell=${spellId}` : undefined}
      onClick={editable ? handleClick : undefined}
      onContextMenu={editable ? handleRightClick : undefined}
    >
      {isChoice ? (
        <OctagonShape
          cx={node.posX}
          cy={node.posY}
          size={half}
          fill="#0a0a0a"
          stroke={borderColor}
          strokeWidth={borderWidth}
        />
      ) : (
        <rect
          x={node.posX - half}
          y={node.posY - half}
          width={NODE_SIZE}
          height={NODE_SIZE}
          rx={isActive ? 50 : half}
          fill="#0a0a0a"
          stroke={borderColor}
          strokeWidth={borderWidth}
        />
      )}
      {editable &&
        selectable &&
        !isSelected &&
        (isChoice ? (
          <OctagonShape
            cx={node.posX}
            cy={node.posY}
            size={half + 24}
            fill="none"
            stroke="rgba(34,255,112,0.9)"
            strokeWidth={10}
          />
        ) : (
          <rect
            x={node.posX - half - 24}
            y={node.posY - half - 24}
            width={NODE_SIZE + 48}
            height={NODE_SIZE + 48}
            rx={isActive ? 70 : half + 24}
            fill="none"
            stroke="rgba(34,255,112,0.9)"
            strokeWidth={10}
          />
        ))}
      {/* Clip icon to shape */}
      <clipPath id={`clip-${node.id}`}>
        {isChoice ? (
          <OctagonShape cx={node.posX} cy={node.posY} size={iconHalf} />
        ) : (
          <rect
            x={node.posX - iconHalf}
            y={node.posY - iconHalf}
            width={ICON_SIZE}
            height={ICON_SIZE}
            rx={isActive ? 40 : iconHalf}
          />
        )}
      </clipPath>
      {resolvedIconUrl && (
        <image
          href={resolvedIconUrl}
          x={node.posX - ICON_IMAGE_SIZE / 2}
          y={node.posY - ICON_IMAGE_SIZE / 2}
          width={ICON_IMAGE_SIZE}
          height={ICON_IMAGE_SIZE}
          clipPath={`url(#clip-${node.id})`}
          style={
            dimmed
              ? { filter: 'grayscale(1)', opacity: DIM_ICON }
              : { filter: `url(#${SHARPEN_ID})` }
          }
        />
      )}
      {/* Only talents with several ranks need a number. */}
      {node.maxRanks > 1 && (
        <g>
          <rect
            x={node.posX - 165}
            y={node.posY + half - 105}
            width={330}
            height={200}
            rx={60}
            fill="#0a0a0a"
            stroke={borderColor}
            strokeWidth={14}
          />
          <text
            x={node.posX}
            y={node.posY + half - 5}
            dy="0.35em"
            textAnchor="middle"
            fill={isSelected ? '#ffffff' : '#d4d4d8'}
            fontSize={150}
            fontFamily="inherit"
            fontWeight="700"
          >
            {Math.min(selection?.ranks ?? 0, node.maxRanks)}/{node.maxRanks}
          </text>
        </g>
      )}
      {/* Hover-only Wowhead tooltip layer (no redirect link). */}
      {spellId && (
        <foreignObject
          x={node.posX - half}
          y={node.posY - half}
          width={NODE_SIZE}
          height={NODE_SIZE}
        >
          <a
            href={`https://www.wowhead.com/spell=${spellId}`}
            data-wowhead={`spell=${spellId}`}
            style={{ display: 'block', width: '100%', height: '100%' }}
            target="_blank"
            rel="noopener noreferrer"
            onPointerDownCapture={(e) => {
              e.preventDefault();
              e.stopPropagation();
            }}
            onPointerUpCapture={(e) => {
              e.preventDefault();
              e.stopPropagation();
            }}
            onMouseDownCapture={(e) => {
              e.preventDefault();
              e.stopPropagation();
            }}
            onMouseUpCapture={(e) => {
              e.preventDefault();
              e.stopPropagation();
            }}
            onClickCapture={(e) => {
              e.preventDefault();
              e.stopPropagation();
              if (editable) handleClick();
            }}
            onPointerDown={(e) => {
              e.preventDefault();
              e.stopPropagation();
            }}
            onMouseDown={(e) => {
              e.preventDefault();
              e.stopPropagation();
            }}
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              if (editable) handleClick();
            }}
            onAuxClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
            }}
            onContextMenu={(e) => {
              e.preventDefault();
              e.stopPropagation();
              if (editable) onRightClick?.(node.id);
            }}
          />
        </foreignObject>
      )}
    </g>
  );
}

function MiniTreeSvg({
  nodes,
  selections,
  allNodes,
}: {
  nodes: TalentNode[];
  selections: Map<number, NodeSelection>;
  allNodes: TalentNode[];
}) {
  const nodeById = useMemo(() => new Map(allNodes.map((n) => [n.id, n])), [allNodes]);
  const sectionIds = useMemo(() => new Set(nodes.map((n) => n.id)), [nodes]);

  if (nodes.length === 0) return null;

  let minX = Infinity,
    maxX = -Infinity,
    minY = Infinity,
    maxY = -Infinity;
  for (const n of nodes) {
    minX = Math.min(minX, n.posX);
    maxX = Math.max(maxX, n.posX);
    minY = Math.min(minY, n.posY);
    maxY = Math.max(maxY, n.posY);
  }
  const pad = 300;
  const vbX = minX - pad;
  const vbY = minY - pad;
  const vbW = maxX - minX + pad * 2;
  const vbH = maxY - minY + pad * 2;

  return (
    <svg
      viewBox={`${vbX} ${vbY} ${vbW} ${vbH}`}
      className="h-full w-full"
      preserveAspectRatio="xMidYMid meet"
    >
      {nodes.map((node) =>
        node.next
          .filter((tid) => sectionIds.has(tid))
          .map((tid) => {
            const target = nodeById.get(tid);
            if (!target) return null;
            const active = selections.has(node.id) && selections.has(tid);
            return (
              <line
                key={`${node.id}-${tid}`}
                x1={node.posX}
                y1={node.posY}
                x2={target.posX}
                y2={target.posY}
                stroke={active ? GOLD : 'rgba(255,255,255,0.08)'}
                strokeWidth={active ? 40 : 24}
                strokeLinecap="round"
              />
            );
          })
      )}
      {nodes.map((node) => {
        const selected = selections.has(node.id);
        const sel = selections.get(node.id);
        const isChoice = node.type === 'choice' && node.entries.length > 1;
        let entry = node.entries[0];
        if (isChoice && sel && sel.choiceIndex >= 0 && sel.choiceIndex < node.entries.length) {
          entry = node.entries[sel.choiceIndex];
        }
        const icon = entry?.icon;
        const r = 140;
        return (
          <g key={node.id} opacity={selected ? 1 : 0.25}>
            <clipPath id={`mini-clip-${node.id}`}>
              <circle cx={node.posX} cy={node.posY} r={r} />
            </clipPath>
            {icon ? (
              <image
                href={`https://render.worldofwarcraft.com/icons/56/${icon}.jpg`}
                x={node.posX - r}
                y={node.posY - r}
                width={r * 2}
                height={r * 2}
                clipPath={`url(#mini-clip-${node.id})`}
              />
            ) : (
              <circle cx={node.posX} cy={node.posY} r={r} fill="rgba(255,255,255,0.08)" />
            )}
            {selected && (
              <circle
                cx={node.posX}
                cy={node.posY}
                r={r}
                fill="none"
                stroke={GOLD}
                strokeWidth={20}
              />
            )}
          </g>
        );
      })}
    </svg>
  );
}

function OctagonShape({
  cx,
  cy,
  size,
  fill,
  stroke,
  strokeWidth,
}: {
  cx: number;
  cy: number;
  size: number;
  fill?: string;
  stroke?: string;
  strokeWidth?: number;
}) {
  const points = Array.from({ length: 8 }, (_, i) => {
    const angle = Math.PI / 8 + (i * Math.PI) / 4;
    return `${cx + size * Math.cos(angle)},${cy + size * Math.sin(angle)}`;
  }).join(' ');

  return (
    <polygon
      points={points}
      fill={fill}
      stroke={stroke}
      strokeWidth={strokeWidth}
      strokeLinejoin="round"
    />
  );
}
