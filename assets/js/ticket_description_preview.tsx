import React from "react";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { components } from "./ticket_description";

export default function TicketDescriptionPreview({
  description,
}: {
  description: string;
}) {
  return (
    <Markdown remarkPlugins={[remarkGfm]} components={components}>
      {description}
    </Markdown>
  );
}
