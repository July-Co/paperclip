// @vitest-environment jsdom

import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { AgentsToolbar } from "./AgentsToolbar";

// July fork: the Agents page passes no onNewAgent for a viewer under PAPERCLIP_MEMBER_SCOPE=strict.

describe("AgentsToolbar New Agent button", () => {
  const props = { query: "", onQueryChange: () => {}, view: "list" as const, onViewChange: () => {} };

  it("renders New Agent when given a handler", () => {
    expect(renderToStaticMarkup(<AgentsToolbar {...props} onNewAgent={() => {}} />)).toContain("New Agent");
  });

  it("leaves it out without one", () => {
    expect(renderToStaticMarkup(<AgentsToolbar {...props} />)).not.toContain("New Agent");
  });
});
