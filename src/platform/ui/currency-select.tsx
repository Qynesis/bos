"use client";
import { useMemo } from "react";
import { COMMON_CURRENCIES, currencyOptions } from "@/platform/money";
import { Select } from "./input";

/** Any ISO currency; the common ones (BDT first) at the top. */
export function CurrencySelect({ name = "currency", defaultValue = "BDT", id, onChange, value }: { name?: string; defaultValue?: string; id?: string; value?: string; onChange?: (v: string) => void }) {
  const opts = useMemo(() => currencyOptions(), []);
  const common = opts.slice(0, COMMON_CURRENCIES.length);
  const rest = opts.slice(COMMON_CURRENCIES.length);
  return (
    <Select
      id={id ?? name}
      name={name}
      {...(value !== undefined ? { value } : { defaultValue })}
      onChange={onChange ? (e) => onChange(e.target.value) : undefined}
    >
      <optgroup label="Common">
        {common.map((c) => (
          <option key={c.code} value={c.code}>
            {c.code} · {c.name}
          </option>
        ))}
      </optgroup>
      <optgroup label="All currencies">
        {rest.map((c) => (
          <option key={c.code} value={c.code}>
            {c.code} · {c.name}
          </option>
        ))}
      </optgroup>
    </Select>
  );
}
