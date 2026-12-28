import type { LucideIcon } from 'lucide-react';
import {
  ChartSpline,
  CircleArrowUp,
  FlaskConical,
  Gem,
  History,
  KeyRound,
  LayoutDashboard,
  ListOrdered,
  Network,
  PackageSearch,
  Route,
  Scale,
  Settings,
  Shield,
  Shirt,
  Skull,
  Star,
  Swords,
  Users,
  Zap,
} from 'lucide-react';

export interface NavPage {
  href: string;
  label: string;
  icon: LucideIcon;
  /** Other addresses that belong to this page. */
  aliases?: string[];
}

export interface NavSection {
  label: string;
  /** Used in the collapsed sidebar, where the full label does not fit. */
  shortLabel?: string;
  icon: LucideIcon;
  /** A section either is a page itself or holds pages. */
  page?: NavPage;
  pages?: NavPage[];
  /** Folded by default in the `pages` layout. */
  foldable?: boolean;
  needsAccount?: boolean;
}

function single(page: NavPage): NavSection {
  return { label: page.label, icon: page.icon, page };
}

export const SETTINGS_PAGE: NavPage = { href: '/settings', label: 'Settings', icon: Settings };

export const NAV_SECTIONS: NavSection[] = [
  single({ href: '/', label: 'Dashboard', icon: LayoutDashboard }),
  single({
    href: '/history',
    label: 'History',
    icon: History,
    aliases: ['/sim', '/shared-result'],
  }),
  single({ href: '/queue', label: 'Queue', icon: ListOrdered }),
  {
    label: 'Sim',
    icon: Swords,
    pages: [
      { href: '/top-gear', label: 'Top Gear', icon: Shield },
      { href: '/quick-sim', label: 'Quick Sim', icon: Zap },
    ],
  },
  {
    label: 'Upgrades',
    icon: CircleArrowUp,
    pages: [
      { href: '/drop-finder', label: 'Drop Finder', icon: PackageSearch },
      { href: '/upgrade-compare', label: 'Crest Upgrades', icon: CircleArrowUp },
      { href: '/wishlist', label: 'Wishlist', icon: Star },
    ],
  },
  {
    label: 'My Characters',
    shortLabel: 'Characters',
    icon: Users,
    needsAccount: true,
    pages: [
      { href: '/characters', label: 'Roster', icon: Users, aliases: ['/character'] },
      { href: '/talent-playground', label: 'Talent Playground', icon: Network },
    ],
  },
  {
    label: 'Analysis',
    icon: ChartSpline,
    foldable: true,
    pages: [
      {
        href: '/analysis/quick-weights',
        label: 'Quick Weights',
        icon: Scale,
        aliases: ['/stat-weights'],
      },
      { href: '/analysis/stat-plot', label: 'Stat Plot', icon: ChartSpline },
      { href: '/analysis/consumable-matrix', label: 'Consumable Matrix', icon: FlaskConical },
      { href: '/analysis/tier-slot-matrix', label: 'Tier Slot Matrix', icon: Shirt },
      { href: '/upgrade/trinkets', label: 'Trinkets', icon: Gem },
    ],
  },
  {
    label: 'Dungeons & Routes',
    shortLabel: 'Dungeons',
    icon: KeyRound,
    foldable: true,
    pages: [
      { href: '/dungeons', label: 'Dungeons', icon: KeyRound },
      { href: '/raids', label: 'Raids', icon: Skull },
      { href: '/dungeon-routes', label: 'Routes', icon: Route },
    ],
  },
];

export function isCurrentPage(page: NavPage, pathname: string): boolean {
  return [page.href, ...(page.aliases ?? [])].some(
    (path) => pathname === path || (path !== '/' && pathname.startsWith(`${path}/`))
  );
}

export function sectionPages(section: NavSection): NavPage[] {
  return section.pages ?? (section.page ? [section.page] : []);
}

export function navTourTarget(label: string): string {
  return `nav-${label.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
}
