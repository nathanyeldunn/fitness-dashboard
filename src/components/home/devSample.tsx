import type { WidgetDefinition } from "./types";

/** Dev-only tile for exercising the Home framework (sizes, settings, paging). Never included in production builds. */
export const devSampleWidget: WidgetDefinition = {
  id: "dev-sample",
  title: "Layout test tile",
  description: "Dev builds only: placeholder for testing sizes, settings and paging.",
  sizes: ["small", "medium", "large"],
  defaultSize: "small",
  settings: [
    {
      key: "tone",
      label: "Accent",
      default: "accent",
      options: [
        { value: "accent", label: "Blue" },
        { value: "success", label: "Green" },
        { value: "warning", label: "Orange" },
      ],
    },
  ],
  pages: [
    { id: "a", label: "Page A" },
    { id: "b", label: "Page B" },
    { id: "c", label: "Page C" },
  ],
  category: "Dev",
  route: "trends",
  render: ({ size, settings, page }) => (
    <div className="home-dev-sample" style={{ color: `var(--${String(settings.tone)})` }}>
      <strong>{page ? page.toUpperCase() : "Test"}</strong>
      <span>{size}</span>
    </div>
  ),
};
