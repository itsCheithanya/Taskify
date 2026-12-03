import React from "react";
import { Field } from "./ui";

export default function DateField({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <Field
      label="Due date (YYYY-MM-DD)"
      value={value}
      onChange={onChange}
      placeholder="2026-12-15"
    />
  );
}
