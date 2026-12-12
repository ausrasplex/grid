// The report email a business can design in Settings › Email templates
// (docs/templates-block.md "Email templates"). The send's own words stay as
// the fallback.

import { clientEmailPlaceholders, emailStarter as part, emailTypeParts, placeholder } from "@grid/block-templates/email-types";

export const sentEmail = emailTypeParts({
  subject: "Report {report_number}: {report_title}",
  placeholders: [
    ...clientEmailPlaceholders("Please find attached our report for 12 Smith St."),
    placeholder("report_number", "Report", "The report number", "R-1001"),
    placeholder("report_revision", "Report", "Rev A, Rev B…", "Rev A"),
    placeholder("report_title", "Report", "The report's title", "Electrical defect report – Unit 4"),
    placeholder("report_item_count", "Report", "How many items", "3"),
    placeholder("job_name", "Report", "The job's name", "Unit 4 inspection"),
  ],
  starters: [
    {
      key: "standard",
      name: "Standard",
      description: "Your header, a short note, the report PDF attached",
      isDefault: true,
      subject: "Report {report_number}: {report_title}",
      preheader: "The report PDF is attached",
      body: [part.header(), part.text("Hi {client_first_name|there},"), part.message(), part.text("The report is attached as a PDF."), part.signature(), part.divider(), part.footer()],
    },
  ],
});
