"use client";

// Rich text in the template editor (TipTap). Saved as TipTap's JSON, which
// the server cleans to the nodes Grid draws (content.ts cleanRich), so no
// HTML is ever stored. Placeholders are chips: type { or tap Placeholder.

import { useEffect, useState } from "react";
import { Node, mergeAttributes } from "@tiptap/core";
import { EditorContent, useEditor, type Editor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { Color, TextStyle } from "@tiptap/extension-text-style";
import TextAlign from "@tiptap/extension-text-align";
import { AlignCenter, AlignLeft, AlignRight, Bold, Braces, Italic, Link2, List, ListOrdered, Palette as PaletteIcon, Quote, Underline } from "lucide-react";
import { Label, NativeSelect, cn } from "@grid/ui";
import type { PlaceholderDef, RichDoc } from "../types";
import { PlaceholderPicker, type Palette } from "./fields";

/** A placeholder chip: {client_name}, kept as one piece. */
const PlaceholderChip = Node.create({
  name: "placeholder",
  group: "inline",
  inline: true,
  atom: true,
  selectable: true,
  addAttributes() {
    return { name: { default: "" } };
  },
  parseHTML() {
    return [{ tag: "span[data-placeholder]", getAttrs: (element) => ({ name: (element as HTMLElement).getAttribute("data-placeholder") }) }];
  },
  renderHTML({ node, HTMLAttributes }) {
    return ["span", mergeAttributes(HTMLAttributes, { "data-placeholder": node.attrs.name, class: "rounded bg-primary/15 px-1 font-mono text-[0.85em]" }), `{${node.attrs.name}}`];
  },
  renderText({ node }) {
    return `{${node.attrs.name}}`;
  },
});

function ToolButton({ label, active, onClick, children }: { label: string; active?: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      aria-pressed={active}
      onMouseDown={(event) => event.preventDefault()}
      onClick={onClick}
      className={cn("inline-flex size-9 items-center justify-center rounded-md hover:bg-hover", active && "bg-muted text-foreground")}
    >
      {children}
    </button>
  );
}

function Toolbar({ editor, palette, onPlaceholder }: { editor: Editor; palette: Palette; onPlaceholder: () => void }) {
  const [colours, setColours] = useState(false);
  const block = editor.isActive("heading", { level: 1 }) ? "h1" : editor.isActive("heading", { level: 2 }) ? "h2" : editor.isActive("heading", { level: 3 }) ? "h3" : "p";
  return (
    <div className="flex flex-wrap items-center gap-0.5 border-b p-1">
      <div className="w-32">
        <NativeSelect
          aria-label="Text style"
          value={block}
          onChange={(event) => {
            const value = event.target.value;
            const chain = editor.chain().focus();
            if (value === "p") chain.setParagraph().run();
            else chain.setHeading({ level: Number(value.slice(1)) as 1 | 2 | 3 }).run();
          }}
          options={[
            { value: "p", label: "Paragraph" },
            { value: "h1", label: "Big heading" },
            { value: "h2", label: "Heading" },
            { value: "h3", label: "Small heading" },
          ]}
        />
      </div>
      <ToolButton label="Bold" active={editor.isActive("bold")} onClick={() => editor.chain().focus().toggleBold().run()}>
        <Bold className="size-4" />
      </ToolButton>
      <ToolButton label="Italic" active={editor.isActive("italic")} onClick={() => editor.chain().focus().toggleItalic().run()}>
        <Italic className="size-4" />
      </ToolButton>
      <ToolButton label="Underline" active={editor.isActive("underline")} onClick={() => editor.chain().focus().toggleUnderline().run()}>
        <Underline className="size-4" />
      </ToolButton>
      <ToolButton
        label="Link"
        active={editor.isActive("link")}
        onClick={() => {
          if (editor.isActive("link")) return void editor.chain().focus().unsetLink().run();
          const href = window.prompt("Link to (https://…, mailto: or tel:)", "https://");
          if (href && /^(https?:\/\/|mailto:|tel:)/i.test(href.trim())) editor.chain().focus().extendMarkRange("link").setLink({ href: href.trim() }).run();
        }}
      >
        <Link2 className="size-4" />
      </ToolButton>
      <ToolButton label="Bullet list" active={editor.isActive("bulletList")} onClick={() => editor.chain().focus().toggleBulletList().run()}>
        <List className="size-4" />
      </ToolButton>
      <ToolButton label="Numbered list" active={editor.isActive("orderedList")} onClick={() => editor.chain().focus().toggleOrderedList().run()}>
        <ListOrdered className="size-4" />
      </ToolButton>
      <ToolButton label="Quote" active={editor.isActive("blockquote")} onClick={() => editor.chain().focus().toggleBlockquote().run()}>
        <Quote className="size-4" />
      </ToolButton>
      <ToolButton label="Align left" active={editor.isActive({ textAlign: "left" })} onClick={() => editor.chain().focus().setTextAlign("left").run()}>
        <AlignLeft className="size-4" />
      </ToolButton>
      <ToolButton label="Centre" active={editor.isActive({ textAlign: "center" })} onClick={() => editor.chain().focus().setTextAlign("center").run()}>
        <AlignCenter className="size-4" />
      </ToolButton>
      <ToolButton label="Align right" active={editor.isActive({ textAlign: "right" })} onClick={() => editor.chain().focus().setTextAlign("right").run()}>
        <AlignRight className="size-4" />
      </ToolButton>
      <div className="relative">
        <ToolButton label="Text colour" onClick={() => setColours(!colours)}>
          <PaletteIcon className="size-4" />
        </ToolButton>
        {colours && (
          <div className="absolute top-10 left-0 z-20 flex gap-1 rounded-lg border bg-popover p-2 shadow-lg">
            {[palette.accent, palette.text, palette.muted, "#b91c1c", "#047857"].map((colour) => (
              <button
                key={colour}
                type="button"
                aria-label={`Colour ${colour}`}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => {
                  editor.chain().focus().setColor(colour).run();
                  setColours(false);
                }}
                className="size-8 rounded-full border"
                style={{ background: colour }}
              />
            ))}
            <button
              type="button"
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => {
                editor.chain().focus().unsetColor().run();
                setColours(false);
              }}
              className="h-8 rounded-full border px-2 text-xs"
            >
              None
            </button>
          </div>
        )}
      </div>
      <ToolButton label="Add a placeholder" onClick={onPlaceholder}>
        <Braces className="size-4" />
      </ToolButton>
    </div>
  );
}

export function RichTextField({ label, value, onChange, placeholders, palette }: { label: string; value: RichDoc; onChange: (value: RichDoc) => void; placeholders: PlaceholderDef[]; palette: Palette }) {
  const [picking, setPicking] = useState(false);
  const editor = useEditor({
    immediatelyRender: false,
    extensions: [
      StarterKit.configure({ code: false, codeBlock: false, strike: false, horizontalRule: false, heading: { levels: [1, 2, 3] }, link: { openOnClick: false, autolink: true, protocols: ["mailto", "tel"] } }),
      TextStyle,
      Color,
      TextAlign.configure({ types: ["heading", "paragraph"] }),
      PlaceholderChip,
    ],
    content: value,
    editorProps: {
      attributes: { class: "min-h-24 px-3 py-2 text-sm outline-none [&_h1]:text-lg [&_h1]:font-bold [&_h2]:font-bold [&_h3]:font-semibold [&_ul]:list-disc [&_ol]:list-decimal [&_ul]:pl-5 [&_ol]:pl-5 [&_blockquote]:border-l-2 [&_blockquote]:pl-2 [&_a]:underline", "aria-label": label },
      // Typing { opens the placeholder list.
      handleTextInput: (_view, _from, _to, text) => {
        if (text !== "{") return false;
        setPicking(true);
        return true;
      },
    },
    onUpdate: ({ editor: changed }) => onChange(changed.getJSON() as RichDoc),
  });

  // Undo and Redo in the template editor change the value from outside.
  useEffect(() => {
    if (!editor) return;
    if (JSON.stringify(editor.getJSON()) !== JSON.stringify(value)) editor.commands.setContent(value, { emitUpdate: false });
  }, [editor, value]);

  return (
    <div className="flex flex-col gap-1.5">
      <Label>{label}</Label>
      <div className="overflow-visible rounded-md border border-input bg-card focus-within:ring-2 focus-within:ring-ring/40">
        {editor && <Toolbar editor={editor} palette={palette} onPlaceholder={() => setPicking(true)} />}
        <EditorContent editor={editor} />
      </div>
      <p className="text-xs text-muted-foreground">Type {"{"} to add a placeholder.</p>
      <PlaceholderPicker
        open={picking}
        onOpenChange={(open) => {
          setPicking(open);
          if (!open) editor?.commands.focus();
        }}
        placeholders={placeholders}
        onPick={(name) => editor?.chain().focus().insertContent({ type: "placeholder", attrs: { name } }).run()}
      />
    </div>
  );
}
