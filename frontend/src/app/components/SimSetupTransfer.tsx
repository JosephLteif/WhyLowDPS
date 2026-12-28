'use client';

import { type ChangeEvent, useId, useMemo, useRef, useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import { parseCharacterInfo } from '@/lib/simc-parser';
import { setupSimcText, type SetupValues } from '../lib/sim-setups';
import {
  exportSimSetup,
  type ImportedSetup,
  MAX_IMPORT_LENGTH,
  parseSimSetupImport,
  type SimSetup,
} from '../lib/sim-setups-store';

const codeBox = 'input-field h-32 resize-y font-mono text-xs leading-relaxed';

export function ExportSetupPanel({
  setup,
  simcInput,
  onClose,
}: {
  setup: SimSetup;
  simcInput: string;
  onClose: () => void;
}) {
  const textId = useId();
  const [message, setMessage] = useState('');
  const text = useMemo(() => exportSimSetup(setup), [setup]);
  const simcText = setupSimcText(setup.values);
  const character = parseCharacterInfo(simcInput);
  const characterName = character?.kind === 'character' ? character.name : '';
  const mentionsCharacter =
    characterName !== '' &&
    [setup.name, ...simcText.map((entry) => entry.text)].some((value) =>
      value.toLowerCase().includes(characterName.toLowerCase())
    );

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setMessage('Copied.');
    } catch {
      setMessage('Copying did not work. Select the text and copy it yourself.');
    }
  };

  const download = () => {
    const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
    const anchor = document.createElement('a');
    const slug = setup.name.replace(/[^a-z0-9]+/gi, '-').replace(/^-+|-+$/g, '');
    anchor.href = url;
    anchor.download = `WhyLowDps-setup-${slug || 'export'}.json`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 0);
  };

  return (
    <div className="space-y-3">
      <label htmlFor={textId} className="label-text">
        Export {setup.name}
      </label>
      <textarea
        id={textId}
        readOnly
        value={text}
        onFocus={(event) => event.target.select()}
        className={codeBox}
      />
      <p className="text-sm text-zinc-300">
        Your character, gear and talents are not included.
        {simcText.length > 0 && ' Your custom SimC text is included.'}
      </p>
      {mentionsCharacter && (
        <p className="text-sm text-amber-300">
          The setup name or its SimC text mentions {characterName}. Change that first if you do not
          want to share it.
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => void copy()} className="btn-sm">
          Copy
        </button>
        <button type="button" onClick={download} className="btn-sm">
          Save as file
        </button>
        <button type="button" onClick={onClose} className="btn-sm">
          Close
        </button>
        <span role="status" className="text-sm text-zinc-300">
          {message}
        </span>
      </div>
    </div>
  );
}

export function ImportSetupPanel({
  onImport,
  onClose,
}: {
  /** Returns false when the setup could not be saved. */
  onImport: (name: string, values: SetupValues) => boolean;
  onClose: () => void;
}) {
  const textId = useId();
  const fileRef = useRef<HTMLInputElement>(null);
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const [checked, setChecked] = useState<ImportedSetup | null>(null);

  const check = (value: string) => {
    setError('');
    setChecked(null);
    try {
      const imported = parseSimSetupImport(value);
      if (imported.simcText.length > 0 || imported.skipped > 0) setChecked(imported);
      else if (onImport(imported.name, imported.values)) onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'This setup could not be read.');
    }
  };

  const readFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setChecked(null);
    if (file.size > MAX_IMPORT_LENGTH) {
      setError('This file is too big to be a sim setup.');
      return;
    }
    try {
      const value = await file.text();
      setText(value);
      check(value);
    } catch {
      setError('This file could not be read.');
    }
  };

  const finish = (withSimcText: boolean) => {
    if (!checked) return;
    const values = { ...checked.values };
    if (!withSimcText) checked.simcText.forEach(({ key }) => delete values[key]);
    if (onImport(checked.name, values)) onClose();
  };

  if (checked) {
    const hasSimcText = checked.simcText.length > 0;
    return (
      <div className="space-y-3">
        <p className="text-base font-medium break-words text-zinc-100">Import {checked.name}?</p>
        {checked.skipped > 0 && (
          <p className="text-sm text-amber-300">
            Some settings in this setup could not be read, so they will be left out.
          </p>
        )}
        {hasSimcText && (
          <div
            role="alert"
            className="space-y-3 rounded-lg border border-amber-500/20 bg-amber-500/5 p-3"
          >
            <p className="flex gap-2 text-sm text-amber-300">
              <AlertTriangle
                className="mt-0.5 h-4 w-4 shrink-0"
                strokeWidth={1.5}
                aria-hidden="true"
              />
              <span>
                This setup has custom SimC text. SimC will run it when you start a sim, and SimC can
                read and write files on the computer it runs on. Only keep it if you trust the
                person who sent it.
              </span>
            </p>
            {checked.simcText.map((entry) => (
              <div key={entry.key}>
                <p className="text-xs font-semibold text-zinc-300">{entry.label}</p>
                <pre
                  tabIndex={0}
                  aria-label={`${entry.label} text`}
                  className="border-border bg-surface-2 mt-1 max-h-48 overflow-auto rounded-lg border p-2 font-mono text-xs break-all whitespace-pre-wrap text-zinc-100"
                >
                  {entry.text}
                </pre>
              </div>
            ))}
          </div>
        )}
        <div className="flex flex-wrap gap-2">
          {hasSimcText && (
            <button type="button" onClick={() => finish(false)} className="btn-sm">
              Import without the SimC text
            </button>
          )}
          <button type="button" onClick={() => finish(true)} className="btn-sm">
            {hasSimcText ? 'I trust it, import everything' : 'Import'}
          </button>
          <button type="button" onClick={onClose} className="btn-sm">
            Cancel
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <label htmlFor={textId} className="label-text">
        Paste an exported setup
      </label>
      <textarea
        id={textId}
        value={text}
        onChange={(event) => setText(event.target.value)}
        className={codeBox}
      />
      {error && (
        <p role="alert" className="text-sm text-red-300">
          {error}
        </p>
      )}
      <input
        ref={fileRef}
        type="file"
        accept=".json,.txt,application/json,text/plain"
        onChange={(event) => void readFile(event)}
        hidden
        aria-label="Setup file"
      />
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => check(text)}
          disabled={!text.trim()}
          className="btn-sm"
        >
          Import
        </button>
        <button type="button" onClick={() => fileRef.current?.click()} className="btn-sm">
          Choose a file
        </button>
        <button type="button" onClick={onClose} className="btn-sm">
          Cancel
        </button>
      </div>
    </div>
  );
}
