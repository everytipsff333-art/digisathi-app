"use client";

import { useFormStatus } from "react-dom";

export function FormSubmitButton({ children = "Save" }: { children?: string }) {
  const { pending } = useFormStatus();

  return (
    <button className="primary-button" disabled={pending} type="submit">
      {pending ? "Saving..." : children}
    </button>
  );
}
