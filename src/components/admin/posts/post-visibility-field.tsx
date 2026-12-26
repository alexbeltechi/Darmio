"use client";

import { Globe, Lock } from "lucide-react";
import {
  DsButton,
  DsDropdown,
  DsDropdownContent,
  DsDropdownRadioGroup,
  DsDropdownRadioItem,
  DsDropdownTrigger,
  DsField,
} from "@beltechi/parabola";
import { POST_VISIBILITIES, POST_VISIBILITY_LABELS, type PostVisibility } from "@/lib/cms/post-visibility";

/** Whether the public site shows this post, as a property: one button with the two choices. */
export function PostVisibilityField({
  value,
  disabled,
  onChange,
}: {
  value: PostVisibility;
  disabled?: boolean;
  onChange: (value: PostVisibility) => void;
}) {
  const label = POST_VISIBILITY_LABELS[value];
  return (
    <DsField label="Visibility">
      <DsDropdown>
        <DsDropdownTrigger asChild>
          <DsButton
            variant="text"
            size="small"
            iconLeft={value === "public" ? Globe : Lock}
            disabled={disabled}
            aria-label={`Visibility: ${label}`}
            className="self-start"
          >
            {label}
          </DsButton>
        </DsDropdownTrigger>
        <DsDropdownContent align="start">
          <DsDropdownRadioGroup value={value} onValueChange={(next) => onChange(next as PostVisibility)}>
            {POST_VISIBILITIES.map((option) => (
              <DsDropdownRadioItem key={option} value={option}>
                {POST_VISIBILITY_LABELS[option]}
              </DsDropdownRadioItem>
            ))}
          </DsDropdownRadioGroup>
        </DsDropdownContent>
      </DsDropdown>
    </DsField>
  );
}
