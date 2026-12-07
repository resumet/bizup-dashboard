"use client";

import { useLayoutEffect, useRef, useState, type ComponentProps } from "react";
import { Input } from "./input";

type Props = Omit<ComponentProps<typeof Input>, "value" | "type" | "onChange" | "defaultValue" | "ref"> & {
  value?: number | string;
  defaultValue?: number | string;
  onValueChange?: (raw: string) => void;
};

export function GroupedNumberInput({ value, defaultValue = "", name, onValueChange, min, max, step = 1, ...props }: Props) {
  const [local, setLocal] = useState(String(defaultValue));
  const raw = String(value ?? local);
  const shown = raw.replace(/^(-?)(\d+)/, (_, sign, digits: string) => sign + digits.replace(/\B(?=(\d{3})+(?!\d))/g, ","));
  const input = useRef<HTMLInputElement>(null);
  const submitted = useRef<HTMLInputElement>(null);
  const caret = useRef<number | null>(null);
  useLayoutEffect(() => {
    const element = input.current;
    if (!element) return;
    const check = document.createElement("input");
    check.type = "number";
    if (min != null) check.min = String(min);
    if (max != null) check.max = String(max);
    check.step = String(step);
    check.value = raw;
    element.setCustomValidity(raw && !check.value ? "숫자를 입력해 주세요." : check.validationMessage);
    if (caret.current !== null) {
      let pos = 0;
      let remaining = caret.current;
      while (pos < shown.length && remaining > 0) if (shown[pos++] !== ",") remaining--;
      element.setSelectionRange(pos, pos);
      caret.current = null;
    }
  });
  return <>
    <Input {...props} ref={input} type="text" inputMode={step === 1 || step === "1" ? "numeric" : "decimal"} value={shown}
      onKeyDown={event => {
        props.onKeyDown?.(event);
        const element = event.currentTarget;
        const pos = element.selectionStart;
        if (event.defaultPrevented || pos == null || pos !== element.selectionEnd) return;
        if (event.key === "Backspace" && shown[pos - 1] === ",") element.setSelectionRange(pos - 1, pos - 1);
        if (event.key === "Delete" && shown[pos] === ",") element.setSelectionRange(pos + 1, pos + 1);
      }}
      onChange={event => {
        const text = event.target.value;
        const next = text.replaceAll(",", "");
        if (!/^-?\d*(?:\.\d*)?$/.test(next) || (next.startsWith("-") && min != null && Number(min) >= 0)
          || (next.includes(".") && (step === 1 || step === "1"))) return;
        caret.current = text.slice(0, event.target.selectionStart ?? text.length).replaceAll(",", "").length;
        if (submitted.current) submitted.current.value = next;
        setLocal(next);
        onValueChange?.(next);
      }} />
    {name && <input ref={submitted} type="hidden" name={name} value={raw} disabled={props.disabled} form={props.form} />}
  </>;
}
