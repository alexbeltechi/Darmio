"use client";

import { useEffect, useMemo, useState } from "react";
import { Copy } from "lucide-react";
import {
  DS_DEFAULT_LIBRARY,
  DsButton,
  dsActiveTheme,
  dsButtonStyleVars,
  dsFamily,
  dsRadiusPx,
  dsThemeButtons,
  dsThemeColourTokens,
  dsThemeFont,
  dsThemeRadius,
  dsToast,
  parseDsThemeConfig,
  parseDsThemeLibrary,
  type DsThemeConfig,
} from "@beltechi/parabola";
import { KIT_TAGS, emailTemplateProblems, kitEmailTemplate, type EmailLook } from "@/lib/newsletter/email-template";

/** The site's published theme as an email's look: light mode, the prose size, the cards' and buttons' corners. */
export function emailLook(theme: DsThemeConfig, siteName: string, siteUrl: string): EmailLook {
  const tokens = dsThemeColourTokens(theme, "light");
  const font = (style: "h1" | "prose") => dsThemeFont(theme, dsFamily(theme, theme.type[style].family).font).family;
  const px = dsRadiusPx(dsThemeRadius(theme));
  const buttons = dsThemeButtons(theme);
  const vars = dsButtonStyleVars(buttons, tokens.button);
  const gradient = vars["--ds-button-image"].match(/#[0-9a-f]{6}/gi);
  const ring = vars["--ds-button-ring"].match(/(\d+)px (#[0-9a-f]{6})\s*$/i);
  return {
    siteName,
    siteUrl,
    colours: {
      page: tokens["surface-subtle"],
      card: tokens.bg,
      text: tokens.fg,
      muted: tokens["fg-muted"],
      border: tokens.border,
      button: tokens.button,
      onButton: tokens["on-button"],
    },
    fonts: { heading: font("h1"), body: font("prose") },
    text: { size: theme.type.prose.size, lineHeight: theme.type.prose.lineHeight },
    headingWeight: theme.type.h1.weight,
    radius: { card: px.lg, button: px.pill },
    button: {
      fill: buttons.fill,
      gradient: gradient && gradient.length === 2 ? [gradient[0], gradient[1]] : undefined,
      border: ring ? `${ring[1]}px solid ${ring[2]}` : undefined,
    },
  };
}

/** Stand-ins for what Kit fills in when it sends, so the preview reads as an email; the button is marked up as Kit's editor marks one. */
const SAMPLE_CONTENT = `<h2>A first look at what's new</h2>
<p>This is where your email goes. Kit puts what you write in its editor here, in your site's fonts and colours.</p>
<p>Links look <a href="#">like this</a>, and a button like this:</p>
<p><a class="email-button" href="#">Read the post</a></p>
<p>Thanks for reading.</p>`;
const SAMPLE_ADDRESS = "Your postal address, from your Kit account";

/**
 * Settings → Integrations → Kit → Email template: an HTML template for Kit
 * in the theme the site wears, with a preview and a copy button. Nothing is
 * sent to Kit; the maker pastes it into Kit's HTML template editor.
 */
export function KitEmailTemplate() {
  const [source, setSource] = useState<{ theme: DsThemeConfig; siteName: string } | null>(null);

  useEffect(() => {
    fetch("/api/admin/settings")
      .then((res) => res.json())
      .then(({ data }) => {
        const published = data?.publishedTheme?.theme;
        const theme = published ? parseDsThemeConfig(published) : dsActiveTheme(parseDsThemeLibrary(data?.themes ?? DS_DEFAULT_LIBRARY)).theme;
        setSource({ theme, siteName: data?.siteName ?? "" });
      })
      .catch((error) => console.error("Failed to load the theme for the email template:", error));
  }, []);

  const html = useMemo(() => (source ? kitEmailTemplate(emailLook(source.theme, source.siteName, window.location.origin)) : null), [source]);
  const preview = useMemo(
    () => html?.replace(KIT_TAGS.content, SAMPLE_CONTENT).replace(KIT_TAGS.address, SAMPLE_ADDRESS).replace(KIT_TAGS.unsubscribe, "#"),
    [html]
  );
  const problems = html ? emailTemplateProblems(html) : [];
  const kb = html ? Math.max(1, Math.round(new TextEncoder().encode(html).length / 1024)) : 0;

  const copy = async () => {
    if (!html) return;
    try {
      await navigator.clipboard.writeText(html);
      dsToast("Template copied", { description: "In Kit: Send → Email Templates → New → HTML, and paste it in." });
    } catch (error) {
      dsToast("Couldn't copy the template", { description: error instanceof Error ? error.message : undefined });
    }
  };

  return (
    <div id="kit-email-template" className="flex scroll-mt-6 flex-col gap-3">
      <h4 className="text-p text-ds-fg">Email template</h4>
      <p className="text-p text-ds-fg-muted">
        Your newsletter in this site&apos;s look: its colours, fonts and buttons, from the published theme. Copy it into Kit as an HTML
        template; Kit fills in the email, your address and the unsubscribe link when it sends.
      </p>
      {preview ? (
        <iframe
          title="Email template preview"
          srcDoc={preview}
          sandbox=""
          className="h-[560px] w-full rounded-ds-lg border border-ds-border bg-ds-surface"
        />
      ) : (
        <div className="h-[560px] w-full animate-pulse rounded-ds-lg bg-ds-surface" />
      )}
      <div className="flex flex-wrap items-center gap-3">
        <DsButton variant="primary" onClick={copy} disabled={!html}>
          <Copy className="size-4" />
          Copy HTML
        </DsButton>
        {html && (
          <span className="text-small text-ds-fg-muted">
            {problems.length ? problems.join(" · ") : `${kb} KB, tables and inline styles, with Kit's content, address and unsubscribe tags`}
          </span>
        )}
      </div>
    </div>
  );
}
