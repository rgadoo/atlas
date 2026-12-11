"use client";

import { useState } from "react";
import { INPUT } from "@/components/fields";

/** One end of a flow: one of our apps, an outside system already known, or a new outside system typed in. */
export function EndPicker({ side, apps, externals, initial }: { side: "from" | "to"; apps: { id: string; name: string }[]; externals: { id: string; name: string }[]; initial: string }) {
  const [value, setValue] = useState(initial);
  return (
    <div className="flex flex-col gap-2">
      <select name={side} required value={value} onChange={(e) => setValue(e.target.value)} className={INPUT}>
        <option value="" disabled>
          Pick one…
        </option>
        <optgroup label="Our apps">
          {apps.map((a) => (
            <option key={a.id} value={`app:${a.id}`}>
              {a.name}
            </option>
          ))}
        </optgroup>
        <optgroup label="Outside systems">
          {externals.map((x) => (
            <option key={x.id} value={`ext:${x.id}`}>
              {x.name}
            </option>
          ))}
          <option value="new">New outside system…</option>
        </optgroup>
      </select>
      {value === "new" && <input name={`${side}New`} required autoFocus maxLength={120} placeholder="Name of the outside system" aria-label="Name of the new outside system" className={INPUT} />}
    </div>
  );
}
