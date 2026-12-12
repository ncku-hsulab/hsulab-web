/**
 * The lab's full English name, with the initials that make HSU marked in the accent colour,
 * and in Chinese pages the Chinese name beneath it.
 */
export function LabName({ className, local }: { className?: string; local?: string }) {
  return (
    <p className={["lab-name", className].filter(Boolean).join(" ")}>
      <span className="lab-name__en" lang="en">
        <b>H</b>ealth, <b>S</b>ports, and <b>U</b>plift Lab
      </span>
      {local && <span className="lab-name__local">{local}</span>}
    </p>
  );
}
