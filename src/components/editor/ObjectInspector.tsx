'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { alignSelection, editSelection, replaceSelectedImage, stackSelection, transformSelectedImage } from '@/lib/canvas/canvasRegistry';
import { commonValue, type ObjectGeometry } from '@/lib/canvas/objectModel';
import { useEditorStore } from '@/store/editorStore';
import { useToastStore } from '@/components/ui/ToastProvider';

function PropertyField<T extends number | string>({
  label, value, placeholder, parse, onCommit, inputMode,
}: {
  label: string;
  value: string;
  placeholder?: string;
  parse: (text: string) => T | null;
  onCommit: (value: T) => void;
  inputMode?: 'decimal';
}) {
  const input = useRef<HTMLInputElement>(null);
  const changed = useRef(false);
  const id = useId();
  const [invalid, setInvalid] = useState(false);

  useEffect(() => {
    if (input.current) input.current.value = value;
    changed.current = false;
  }, [value]);

  const commit = () => {
    if (!input.current || !changed.current) return;
    const parsed = parse(input.current.value.trim());
    if (parsed === null) { setInvalid(true); return; }
    changed.current = false;
    setInvalid(false);
    onCommit(parsed);
  };

  return (
    <div className="grid min-w-0 gap-1 text-xs font-medium text-[var(--editor-muted)]">
      <label htmlFor={id}>{label}</label>
      <input id={id} ref={input} aria-invalid={invalid || undefined} aria-describedby={invalid ? `${id}-error` : undefined}
        defaultValue={value} placeholder={placeholder} inputMode={inputMode}
        className="min-h-8 w-full rounded-md border border-[var(--editor-outline)] px-2 py-1 text-base tabular-nums text-[var(--editor-text)] md:text-sm"
        onChange={() => { changed.current = true; setInvalid(false); }} onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === 'Enter') { event.preventDefault(); commit(); }
          if (event.key === 'Escape') {
            event.stopPropagation();
            event.currentTarget.value = value;
            changed.current = false;
            setInvalid(false);
          }
        }} />
      {invalid && <span id={`${id}-error`} role="alert" className="text-[var(--editor-danger)]">
        {inputMode ? 'Enter a number within the allowed range.' : 'Enter a hex color such as #15599B.'}
      </span>}
    </div>
  );
}

function NumberProperty({ label, value, min, max, onCommit }: {
  label: string; value: number | null; min?: number; max?: number; onCommit: (value: number) => void;
}) {
  return (
    <PropertyField label={label} value={value === null ? '' : String(Math.round(value * 10) / 10)}
      placeholder={value === null ? 'Mixed' : undefined} inputMode="decimal"
      parse={(text) => {
        if (!text) return null;
        const number = Number(text);
        return Number.isFinite(number) && (min === undefined || number >= min) && (max === undefined || number <= max) ? number : null;
      }}
      onCommit={onCommit} />
  );
}

const geometryFields: { field: keyof ObjectGeometry; label: string; min?: number }[] = [
  { field: 'x', label: 'X (pt)' }, { field: 'y', label: 'Y (pt)' },
  { field: 'width', label: 'Width (pt)', min: 0.1 }, { field: 'height', label: 'Height (pt)', min: 0.1 },
  { field: 'angle', label: 'Rotation (° clockwise)' },
];

export default function ObjectInspector() {
  const replacementInput = useRef<HTMLInputElement>(null);
  const addToast = useToastStore((state) => state.addToast);
  const ids = useEditorStore((state) => state.selectedIds);
  const objects = useEditorStore((state) => state.objects);
  const page = useEditorStore((state) => state.currentPageIndex);
  const selection = objects.filter((object) => ids.includes(object.id));
  const single = selection.length === 1 ? selection[0] : null;
  if (!selection.length) return null;
  const colorFields = [
    { field: 'fill' as const, label: 'Fill color' },
    { field: 'stroke' as const, label: 'Stroke color' },
  ];
  const fontSize = commonValue(selection, 'fontSize');
  const fontFamily = commonValue(selection, 'fontFamily');
  const textAlign = commonValue(selection, 'textAlign');
  const lineHeight = commonValue(selection, 'lineHeight');
  const charSpacing = commonValue(selection, 'charSpacing');
  const strokeWidth = commonValue(selection, 'strokeWidth');
  const opacity = commonValue(selection, 'opacity');

  return (
    <div key={ids.join(',')} className="space-y-4 bg-white p-4">
      <h3 className="text-base font-semibold">
        {single ? `${single.kind} on page ${page + 1}` : `${selection.length} objects on page ${page + 1}`}
      </h3>

      <fieldset className="grid grid-cols-2 gap-3">
        <legend className="mb-2 text-xs font-semibold text-[var(--editor-muted)]">Appearance</legend>
        {colorFields.map(({ field, label }) => {
          const value = commonValue(selection, field);
          if (value === undefined) return null;
          return <PropertyField key={field} label={label} value={value ?? ''}
            placeholder={value === null ? 'Mixed' : undefined} parse={(text) => /^#[\da-f]{6}$/i.test(text) ? text : null}
            onCommit={(color: string) => editSelection({ field, value: color })} />;
        })}
        {strokeWidth !== undefined && <NumberProperty label="Stroke width (pt)" value={strokeWidth} min={0}
          onCommit={(value) => editSelection({ field: 'strokeWidth', value })} />}
        <NumberProperty label="Opacity (%)" value={opacity == null ? null : opacity * 100} min={0} max={100}
          onCommit={(value) => editSelection({ field: 'opacity', value: value / 100 })} />
      </fieldset>

      {fontSize !== undefined && (
        <fieldset className="grid grid-cols-2 gap-3">
          <legend className="mb-2 text-xs font-semibold text-[var(--editor-muted)]">Text</legend>
          <label className="grid min-w-0 gap-1 text-xs font-medium text-[var(--editor-muted)]">
            Font
            <select className="w-full rounded-md border border-[var(--editor-outline)] p-1 text-sm" value={fontFamily ?? ''}
              onChange={(event) => editSelection({ field: 'fontFamily', value: event.target.value })}>
              {fontFamily === null && <option value="" disabled>Mixed</option>}
              {[...new Set([fontFamily, 'Inter', 'Arial', 'Georgia', 'Times New Roman', 'Courier New'].filter(Boolean))].map((font) =>
                <option key={font} value={font ?? undefined}>{font}</option>)}
            </select>
          </label>
          <NumberProperty label="Font size (pt)" min={0.1} value={fontSize}
            onCommit={(value) => editSelection({ field: 'fontSize', value })} />
          {lineHeight !== undefined && <NumberProperty label="Line spacing (×)" min={0.5} max={5} value={lineHeight}
            onCommit={(value) => editSelection({ field: 'lineHeight', value })} />}
          {charSpacing !== undefined && <NumberProperty label="Letter spacing (‰ em)" min={-100} max={1000} value={charSpacing}
            onCommit={(value) => editSelection({ field: 'charSpacing', value })} />}
          <label className="col-span-2 grid gap-1 text-xs font-medium text-[var(--editor-muted)]">
            Text alignment
            <select className="rounded-md border border-[var(--editor-outline)] p-1 text-sm" value={textAlign ?? ''}
              onChange={(event) => editSelection({ field: 'textAlign', value: event.target.value })}>
              {textAlign === null && <option value="" disabled>Mixed</option>}
              {['left', 'center', 'right', 'justify'].map((alignment) => <option key={alignment} value={alignment}>{alignment}</option>)}
            </select>
          </label>
          <div className="col-span-2 flex flex-wrap gap-1">
            {(['bold', 'italic', 'underline'] as const).map((field) => {
              const value = commonValue(selection, field);
              return <Button key={field} size="sm" variant="ghost" className="workspace-tool capitalize"
                aria-pressed={value === null ? 'mixed' : value}
                onClick={() => editSelection({ field, value: value !== true })}>{field}</Button>;
            })}
          </div>
        </fieldset>
      )}

      {single && (
        <fieldset className="grid grid-cols-2 gap-3">
          <legend className="mb-2 text-xs font-semibold text-[var(--editor-muted)]">Geometry</legend>
          {geometryFields.filter(({ field }) => single.kind !== 'Text' || (field !== 'height' && (single.wraps || field !== 'width'))).map(({ field, label, min }) => (
            <NumberProperty key={field} label={single.wraps && field === 'width' ? 'Wrap width (pt)' : label} min={min} value={single.geometry[field]}
              onCommit={(value) => editSelection({ field, value })} />
          ))}
          {single.aspectLocked !== undefined && (
            <label className="col-span-2 flex min-h-8 items-center gap-2 text-sm">
              <input type="checkbox" checked={single.aspectLocked} onChange={(event) => editSelection({ field: 'aspectLocked', value: event.target.checked })} />
              Lock aspect ratio
            </label>
          )}
        </fieldset>
      )}

      <fieldset className="flex flex-wrap gap-1">
        <legend className="mb-2 text-xs font-semibold text-[var(--editor-muted)]">Arrange</legend>
        <Button variant="ghost" size="sm" onClick={() => stackSelection('front')}>Bring to front</Button>
        <Button variant="ghost" size="sm" onClick={() => stackSelection('back')}>Send to back</Button>
        <Button variant="ghost" size="sm" onClick={() => stackSelection('forward')}>Bring forward</Button>
        <Button variant="ghost" size="sm" onClick={() => stackSelection('backward')}>Send backward</Button>
        {!single && (['left', 'right', 'top', 'bottom', 'horizontal center', 'vertical center'] as const).map((edge) => (
          <Button key={edge} variant="ghost" size="sm" onClick={() => { void alignSelection(edge); }}>Align {edge}</Button>
        ))}
      </fieldset>
      {single?.kind === 'Image' && <fieldset className="flex flex-wrap gap-1">
        <legend className="mb-2 text-xs font-semibold text-[var(--editor-muted)]">Image transform</legend>
        <input ref={replacementInput} hidden type="file" accept="image/png,image/jpeg,image/webp,image/gif,image/bmp"
          onChange={(event) => {
            const file = event.currentTarget.files?.[0];
            event.currentTarget.value = '';
            if (file) void replaceSelectedImage(file).catch((error) => addToast({ type: 'error', message: error instanceof Error ? error.message : 'Could not replace the image.' }));
          }} />
        <Button variant="ghost" size="sm" onClick={() => replacementInput.current?.click()}>Replace image</Button>
        <Button variant="ghost" size="sm" onClick={() => transformSelectedImage('clockwise')}>Rotate right 90°</Button>
        <Button variant="ghost" size="sm" onClick={() => transformSelectedImage('counterclockwise')}>Rotate left 90°</Button>
        <Button variant="ghost" size="sm" onClick={() => transformSelectedImage('flip-x')}>Flip horizontally</Button>
        <Button variant="ghost" size="sm" onClick={() => transformSelectedImage('flip-y')}>Flip vertically</Button>
      </fieldset>}
    </div>
  );
}
