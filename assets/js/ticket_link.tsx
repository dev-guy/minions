import React from "react";
import { ExternalLink } from "./external_link";
import { LinkIcon } from "./link_icons";
import { ticketUrlPrefix, ticketSystems } from "./linear_workspace";
import {
  ticketJumpLabel,
  webUrl,
  scopedTicketUrl,
  systemTicketUrl,
  type TicketSystem,
} from "./ticket_reference";
import { followLink, ticketRowPath } from "./routes";

export type TicketLinkTicket = {
  identifier: string;
  url?: string | null;
  title?: string | null;
  ticketSystem?: TicketSystem | null;
};

export function ticketUrl(ticket: TicketLinkTicket) {
  if (ticket.ticketSystem)
    return systemTicketUrl(ticket.ticketSystem, ticket.identifier, ticket.url);
  if (ticket.url) return webUrl(ticket.url) ? ticket.url : null;
  if (/[\/#]/.test(ticket.identifier))
    return scopedTicketUrl(ticketSystems(), ticket.identifier);
  if (!/^[A-Z][A-Z0-9]*-\d+$/.test(ticket.identifier)) return null;
  const prefix = ticketUrlPrefix();
  return prefix && prefix + encodeURIComponent(ticket.identifier);
}

// A ticket link with "ID: Title" on hover. The ID opens the ticket's row in
// the Tickets table, or `to` (false: external only); the ↗ opens its provider.
// With `icon`, a ticket glyph leads the ID inside the link.
export function TicketLink({
  ticket,
  icon = false,
  to = ticketRowPath(ticket.identifier),
  children,
}: {
  ticket: TicketLinkTicket;
  icon?: boolean;
  to?: string | false;
  children?: React.ReactNode;
}) {
  const href = ticketUrl(ticket);
  const tooltip = ticket.title && `${ticket.identifier}: ${ticket.title}`;
  const label = children ?? (
    <span className="external-link-label">{ticket.identifier}</span>
  );
  if (!href)
    return to ? (
      <span className="external-link-actions">
        <a
          className="external-link"
          href={to}
          data-tooltip={tooltip || undefined}
          onClick={(event) => followLink(event)}
        >
          {icon && <LinkIcon kind="ticket" />}
          {label}
        </a>
      </span>
    ) : (
      <>{label}</>
    );
  return (
    <ExternalLink
      href={href}
      appHref={to || undefined}
      jumpLabel={ticketJumpLabel(href)}
      tooltip={tooltip}
      copyLabel={`Copy ${ticket.identifier} link`}
      copyTooltip="Copy ticket link"
    >
      {icon && <LinkIcon kind="ticket" />}
      {label}
    </ExternalLink>
  );
}
