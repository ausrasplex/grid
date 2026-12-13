// The handover email a business can design in Settings › Email templates
// (docs/templates-block.md "Email templates"). The send's own words stay as
// the fallback.

import { clientEmailPlaceholders, emailStarter as part, emailTypeParts, placeholder } from "@grid/block-templates/email-types";

export const linkEmail = emailTypeParts({
  subject: "{document_title}: {job_name}",
  placeholders: [
    ...clientEmailPlaceholders("Here's the handover sheet for 12 Smith St: what's installed, room by room, with brands, finishes and links."),
    placeholder("document_title", "Handover", "What the sheet is called (Settings › Handover)", "Fixtures & Finishes Schedule"),
    placeholder("job_name", "Handover", "The job's name", "12 Smith St"),
    placeholder("handover_link", "Handover", "The link to see it any time, or download it again", "https://grid.example.com/h/abc123"),
  ],
  starters: [
    {
      key: "standard",
      name: "Standard",
      description: "Your header, a button to the handover sheet, the PDF attached",
      isDefault: true,
      subject: "{document_title}: {job_name}",
      preheader: "What's installed, room by room",
      body: [
        part.header(),
        part.text("Hi {client_first_name|there},"),
        part.message(),
        part.button("See the handover sheet", "{handover_link}", "handover_link"),
        part.text("You can see it any time, or download it again. The PDF is attached too."),
        part.signature(),
        part.divider(),
        part.footer(),
      ],
    },
  ],
});
