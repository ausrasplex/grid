// Elements only reports have (docs/reports-block.md "The PDF"): the job and
// client box, the Sections, the Standards for the whole report, the items
// with their photos, and a summary table of the items. The heading with the
// business's details is Grid's own Document header element. Drawn from the
// data handed over, never live lookups.

import type { Choice, ElementDef } from "@grid/block-templates/types";
import { SEVERITY_PRINT, standardLineText, type ReportDocData, type ReportDocItem } from "./values";

const choices = (...pairs: [string, string][]): Choice[] => pairs.map(([value, label]) => ({ value, label }));
const ALL_STYLE = ["colours", "spacing", "border", "size", "alignment", "shadow", "text"] as const;

const box = { border: "1px solid #e5e7eb", borderRadius: 6, padding: "8px 10px" };

function SeverityTag({ severity }: { severity: { name: string; colour: string } }) {
  return (
    <span style={{ display: "inline-block", background: SEVERITY_PRINT[severity.colour] ?? SEVERITY_PRINT.GREY, color: "#ffffff", fontSize: "8.5pt", fontWeight: 700, borderRadius: 999, padding: "1px 8px", verticalAlign: "middle" }}>
      {severity.name}
    </span>
  );
}

const PHOTO_HEIGHT: Record<string, number> = { small: 110, medium: 170, large: 260 };

const details: ElementDef<ReportDocData> = {
  type: "reports.details",
  label: "Job and client",
  group: "Report",
  description: "Where the inspection was and who it's for",
  icon: "Briefcase",
  styleGroups: [...ALL_STYLE],
  fields: [
    { key: "jobLabel", label: "Job label", kind: "text", default: "Site" },
    { key: "showJobNumber", label: "Job number", kind: "toggle", default: true },
    { key: "showClient", label: "Client box", kind: "toggle", default: true },
    { key: "clientLabel", label: "Client label", kind: "text", default: "Prepared for", showIf: { key: "showClient", values: [true] } },
    { key: "showClientContact", label: "Client's email and phone", kind: "toggle", default: true, showIf: { key: "showClient", values: [true] } },
  ],
  render: ({ options, data, fill }) => {
    const job = (
      <div style={{ ...box, flex: 1 }}>
        <div className="muted small">{fill(options.jobLabel as string)}</div>
        <div style={{ fontWeight: 700 }}>{data.job.siteAddress || data.job.name}</div>
        <div className="text small">{[data.job.siteAddress ? data.job.name : null, options.showJobNumber && data.job.number ? `Job ${data.job.number}` : null].filter(Boolean).join("\n")}</div>
      </div>
    );
    const client =
      options.showClient && data.client ? (
        <div style={{ ...box, flex: 1 }}>
          <div className="muted small">{fill(options.clientLabel as string)}</div>
          <div style={{ fontWeight: 700 }}>{data.client.businessName || data.client.name}</div>
          <div className="text small">
            {[data.client.businessName && data.client.businessName !== data.client.name ? data.client.name : null, data.client.address, options.showClientContact ? data.client.email : null, options.showClientContact ? data.client.phone : null]
              .filter(Boolean)
              .join("\n")}
          </div>
        </div>
      ) : null;
    return (
      <div className="avoid" style={{ display: "flex", gap: 16 }}>
        {job}
        {client}
      </div>
    );
  },
};

const sections: ElementDef<ReportDocData> = {
  type: "reports.sections",
  label: "Sections",
  group: "Report",
  description: "The report's Sections: Attendance, Recommendations… (left out when there are none)",
  icon: "Pilcrow",
  styleGroups: [...ALL_STYLE],
  fields: [{ key: "titleSize", label: "Title size", kind: "select", choices: choices(["large", "Large"], ["medium", "Medium"], ["small", "Small, in capitals"]), default: "medium" }],
  render: ({ options, data, preview }) => {
    if (!data.sections.length) return preview ? <div className="empty-hint">The report&apos;s Sections go here</div> : null;
    const titleStyle =
      options.titleSize === "large"
        ? { fontSize: "14pt", fontWeight: 700, margin: "0 0 4px" }
        : options.titleSize === "small"
          ? { fontSize: "9pt", fontWeight: 700, letterSpacing: "0.06em", textTransform: "uppercase" as const, margin: "0 0 3px" }
          : { fontSize: "11.5pt", fontWeight: 700, margin: "0 0 3px" };
    return (
      <div>
        {data.sections.map((section, index) => (
          <div key={index} style={{ marginBottom: 12 }}>
            {section.title && (
              <h3 className="accent" style={titleStyle}>
                {section.title}
              </h3>
            )}
            {section.body && <div className="text">{section.body}</div>}
          </div>
        ))}
      </div>
    );
  },
};

const standards: ElementDef<ReportDocData> = {
  type: "reports.standards",
  label: "Standards",
  group: "Report",
  description: "The Standards the whole report was done against. Only with a Standards Block installed; left out when there are none.",
  icon: "ScrollText",
  styleGroups: [...ALL_STYLE],
  fields: [
    { key: "heading", label: "Heading", kind: "text", default: "Standards" },
    { key: "showBookTitle", label: "Book titles (Wiring Rules)", kind: "toggle", default: true },
  ],
  render: ({ options, data, fill, preview }) => {
    if (!data.standards.length) return preview ? <div className="empty-hint">The report&apos;s Standards go here</div> : null;
    return (
      <div className="avoid">
        {fill(options.heading as string) && <h3 style={{ fontSize: "11.5pt", fontWeight: 700, margin: "0 0 4px" }}>{fill(options.heading as string)}</h3>}
        <ul style={{ margin: 0, paddingLeft: 18 }}>
          {data.standards.map((line, index) => (
            <li key={index}>
              {standardLineText(line)}
              {options.showBookTitle && line.bookTitle ? <span className="muted"> {line.bookTitle}</span> : null}
              {line.note ? <span className="muted"> · {line.note}</span> : null}
            </li>
          ))}
        </ul>
      </div>
    );
  },
};

const itemTable: ElementDef<ReportDocData> = {
  type: "reports.itemTable",
  label: "Items table",
  group: "Report",
  description: "A short table of the items: number, title, severity and where",
  icon: "Table",
  styleGroups: [...ALL_STYLE],
  fields: [
    { key: "heading", label: "Heading", kind: "text", default: "Summary" },
    { key: "showLocation", label: "Where", kind: "toggle", default: true },
  ],
  render: ({ options, data, fill }) => (
    <div>
      {fill(options.heading as string) && <h3 style={{ fontSize: "11.5pt", fontWeight: 700, margin: "0 0 6px" }}>{fill(options.heading as string)}</h3>}
      <table>
        <thead>
          <tr>
            <th style={{ width: 28 }}>#</th>
            <th>Item</th>
            <th>Severity</th>
            {options.showLocation ? <th>Where</th> : null}
          </tr>
        </thead>
        <tbody>
          {data.items.map((item) => (
            <tr key={item.number}>
              <td>{item.number}</td>
              <td>{item.title}</td>
              <td>{item.severity ? <SeverityTag severity={item.severity} /> : <span className="muted">—</span>}</td>
              {options.showLocation ? <td>{item.location ?? ""}</td> : null}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  ),
};

function ItemBlock({ item, options }: { item: ReportDocItem; options: Record<string, unknown> }) {
  const perRow = Number(options.photosPerRow) || 2;
  const height = PHOTO_HEIGHT[options.photoSize as string] ?? PHOTO_HEIGHT.medium;
  const photos = item.photos.filter((photo) => photo.src);
  return (
    <div style={{ marginBottom: 18, breakInside: options.layout === "compact" ? "avoid" : undefined }}>
      <div className="avoid" style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", borderBottom: "1px solid #e5e7eb", paddingBottom: 4, marginBottom: 6 }}>
        <span style={{ fontSize: "12pt", fontWeight: 700 }}>
          {item.number}. {item.title}
        </span>
        {options.showSeverity && item.severity ? <SeverityTag severity={item.severity} /> : null}
        {options.showLocation && item.location ? <span className="muted small">{item.location}</span> : null}
      </div>
      {options.showNotes && item.notes ? <div className="text" style={{ marginBottom: 6 }}>{item.notes}</div> : null}
      {options.showStandards && item.standards.length ? (
        <div className="small" style={{ marginBottom: 6 }}>
          {item.standards.map((line, index) => (
            <div key={index}>
              {standardLineText(line)}
              {line.note ? <span className="muted"> · {line.note}</span> : null}
            </div>
          ))}
        </div>
      ) : null}
      {photos.length ? (
        <div style={{ display: "grid", gridTemplateColumns: `repeat(${perRow}, 1fr)`, gap: 8 }}>
          {photos.map((photo, index) => (
            <figure key={index} className="avoid" style={{ margin: 0 }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={photo.src!} alt="" style={{ width: "100%", height, objectFit: "cover", borderRadius: 4, background: "#f3f4f6" }} />
              {options.showCaptions && (photo.caption || photo.date) ? (
                <figcaption className="small muted" style={{ marginTop: 2 }}>
                  {[photo.tag === "BEFORE" ? "Before" : photo.tag === "AFTER" ? "After" : null, photo.caption, photo.date].filter(Boolean).join(" · ")}
                </figcaption>
              ) : null}
            </figure>
          ))}
        </div>
      ) : null}
    </div>
  );
}

const items: ElementDef<ReportDocData> = {
  type: "reports.items",
  label: "Items",
  group: "Report",
  description: "Each item with its severity, where it is, notes, Standards and photos",
  icon: "Rows3",
  styleGroups: [...ALL_STYLE],
  fields: [
    { key: "heading", label: "Heading", kind: "text", default: "Items" },
    { key: "layout", label: "Layout", kind: "select", choices: choices(["flow", "One after another"], ["compact", "Kept together (no item split across pages)"], ["pageEach", "Each on its own page"]), default: "flow" },
    { key: "photosPerRow", label: "Photos per row", kind: "select", choices: choices(["1", "1"], ["2", "2"], ["3", "3"], ["4", "4"]), default: "2" },
    { key: "photoSize", label: "Photo height", kind: "select", choices: choices(["small", "Small"], ["medium", "Medium"], ["large", "Large"]), default: "medium" },
    { key: "showSeverity", label: "Severity", kind: "toggle", default: true },
    { key: "showLocation", label: "Where", kind: "toggle", default: true },
    { key: "showNotes", label: "Notes", kind: "toggle", default: true },
    { key: "showStandards", label: "Standards", kind: "toggle", default: true },
    { key: "showCaptions", label: "Photo captions and dates", kind: "toggle", default: true },
  ],
  render: ({ options, data, fill, preview }) => {
    if (!data.items.length) return preview ? <div className="empty-hint">The report&apos;s items go here</div> : null;
    return (
      <div>
        {fill(options.heading as string) && <h2 className="accent" style={{ fontSize: "14pt", fontWeight: 700, margin: "0 0 8px" }}>{fill(options.heading as string)}</h2>}
        {data.items.map((item, index) => (
          <div key={item.number} style={options.layout === "pageEach" && index < data.items.length - 1 ? { breakAfter: "page" } : undefined}>
            <ItemBlock item={item} options={options} />
          </div>
        ))}
      </div>
    );
  },
};

export const reportElements: ElementDef<ReportDocData>[] = [details, sections, standards, itemTable, items];
