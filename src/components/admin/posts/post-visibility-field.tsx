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
import {
  effectivePostVisibility,
  POST_VISIBILITIES,
  POST_VISIBILITY_LABELS,
  postVisibilityInWords,
  type PostVisibility,
  type Visibility,
} from "@/lib/cms/projects";

/**
 * A post's own say on the public site, as a property: a label and one button
 * that shows the result in words ("Public", "Private", "Public, project is
 * private") and opens the three choices. "Same as project" follows the
 * project; the others override it for this post alone.
 */
export function PostVisibilityField({
  value,
  project,
  disabled,
  onChange,
}: {
  value: PostVisibility;
  /** The project's own visibility; unknown while it loads. */
  project: Visibility | null;
  disabled?: boolean;
  onChange: (value: PostVisibility) => void;
}) {
  const own = { siteVisibility: value };
  const result = project ? effectivePostVisibility(own, project) : value === "private" ? "private" : "public";
  const words = project ? postVisibilityInWords(own, project) : POST_VISIBILITY_LABELS[value];
  return (
    <DsField label="Visibility">
      <DsDropdown>
        <DsDropdownTrigger asChild>
          <DsButton
            variant="text"
            size="small"
            iconLeft={result === "public" ? Globe : Lock}
            disabled={disabled}
            aria-label={`Visibility: ${words}`}
            className="self-start"
          >
            {words}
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
