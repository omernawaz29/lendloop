import {
  useId,
  type InputHTMLAttributes,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from "react";

const CONTROL =
  "w-full rounded-md border border-neutral-400 bg-white px-3 py-1.5 text-sm focus-visible:outline-2 focus-visible:outline-blue-600";

function Label({ htmlFor, text }: { htmlFor: string; text: string }) {
  return (
    <label htmlFor={htmlFor} className="mb-1 block text-sm font-medium">
      {text}
    </label>
  );
}

export function Input({
  label,
  ...props
}: InputHTMLAttributes<HTMLInputElement> & { label: string }) {
  const id = useId();
  return (
    <div>
      <Label htmlFor={id} text={label} />
      <input id={id} className={CONTROL} {...props} />
    </div>
  );
}

export function TextArea({
  label,
  ...props
}: TextareaHTMLAttributes<HTMLTextAreaElement> & { label: string }) {
  const id = useId();
  return (
    <div>
      <Label htmlFor={id} text={label} />
      <textarea id={id} rows={3} className={CONTROL} {...props} />
    </div>
  );
}

export function Select({
  label,
  options,
  ...props
}: SelectHTMLAttributes<HTMLSelectElement> & {
  label: string;
  options: Record<string, string>;
}) {
  const id = useId();
  return (
    <div>
      <Label htmlFor={id} text={label} />
      <select id={id} className={CONTROL} {...props}>
        {Object.entries(options).map(([value, text]) => (
          <option key={value} value={value}>
            {text}
          </option>
        ))}
      </select>
    </div>
  );
}
