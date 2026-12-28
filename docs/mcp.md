# Designing with an AI agent (MCP)

Planbreeze has an [MCP](https://modelcontextprotocol.io) server, so that Claude and other AI apps on your computer can design in it: draw rooms with doors and windows, furnish them, choose floors, walls, ceilings and lights, check for what doesn't fit, measure for materials, and look at the result, on the plan and in 3D.

It works in the plan open in your browser. You watch it being made, and can undo any of it.

## Setting it up

In Planbreeze, on a computer: the robot in the top bar (**Design with an AI agent**) has these with the addresses filled in, ready to copy.

**Claude Desktop.** Download [planbreeze.mcpb](https://ahmadwael28.github.io/planbreeze/mcp/planbreeze.mcpb), open it with Claude Desktop, and press Install. Or in Claude: Settings › Extensions › Advanced settings › Install Extension.

**Claude Code.** In PowerShell or the command prompt on Windows:

```
claude mcp add --scope user planbreeze "--" cmd /c npx -y "https://ahmadwael28.github.io/planbreeze/mcp/planbreeze-mcp.tgz?v=1.0.0"
```

On a Mac or Linux:

```
claude mcp add --scope user planbreeze "--" npx -y "https://ahmadwael28.github.io/planbreeze/mcp/planbreeze-mcp.tgz?v=1.0.0"
```

**Cursor, VS Code and other apps.** Add this to the app's MCP settings (on Windows: `"command": "cmd"`, and `"/c", "npx"` first in `args`):

```json
{
  "mcpServers": {
    "planbreeze": {
      "command": "npx",
      "args": ["-y", "https://ahmadwael28.github.io/planbreeze/mcp/planbreeze-mcp.tgz?v=1.0.0"]
    }
  }
}
```

It needs Node.js 20 or newer (Claude Desktop brings its own). There's also the server as one file, [planbreeze-mcp.mjs](https://ahmadwael28.github.io/planbreeze/mcp/planbreeze-mcp.mjs), to run with `node`.

## Using it

Ask for what you want: *"Design a two-bedroom flat in Planbreeze, 90 m², with an open kitchen"*, *"Put a wardrobe on the bedroom's longest free wall"*, *"What would the living room look like with a cove ceiling? Show me at night."*

The first time it's needed, Planbreeze opens in your browser and asks what the agent may work on:

- **This plan**: the one you have open, and new ones it starts;
- **A copy of this plan**: yours stays as it is;
- **All my plans**: it can also list your plans, and open them.

While it's connected, its name is in the top bar: click it to see what it's doing, or to disconnect it. Reloading the page keeps it. It can't delete plans.

Your browser may ask whether Planbreeze may reach other apps on this device: that's the agent's app, so allow it. Safari may not let a website do that at all; use Chrome, Edge or Firefox.

## What goes where

The server runs on your computer, started by the agent's app, and listens on your computer alone (`127.0.0.1`, a port from 47811 to 47830), only once a tool is used. It accepts only Planbreeze's own page, and only with the key in the link it opened, which works once. Nothing is let in before you press Allow.

Planbreeze sends nothing to anyone else because of it. But what the agent reads (the plan's rooms, names and sizes, and pictures of it) goes to the AI that the agent's app uses, like the rest of your conversation with it.

## Settings

| Environment variable | |
| --- | --- |
| `PLANBREEZE_URL` | Where Planbreeze is, if you run a copy of your own (`http://localhost:5173/`). In Claude Desktop it's in the extension's settings. |
| `PLANBREEZE_OPEN=0` | Don't open the browser: the agent gives you the link instead. |

## The tools

| | |
| --- | --- |
| `open_planbreeze` | Open it and ask to be let in (the others do so by themselves the first time) |
| `get_plan`, `check_plan`, `measure` | Read the plan; what's wrong on it; areas and quantities |
| `look` | A picture: the plan, its ceilings and lights, a room in 3D by day or night, or the whole floor from above |
| `add_rooms`, `edit_rooms` | Rooms: shapes, openings, floors, walls, ceilings, skirting |
| `search_library`, `describe_item`, `place_items`, `edit_items` | Everything in the library, with its styles, sizes and options |
| `design_rooms` | Furnish and light whole rooms in a style |
| `remove`, `undo` | Take things away; take back its own changes (never yours) |
| `floors`, `new_plan`, `list_plans`, `open_plan` | Floors and plans |

## How it's made

- `src/agent/` is in the app: the tools and what they accept (`tools.ts`), doing them in the editor (`run.ts` and the rest), the pictures (`look.tsx`) and the connection (`link.ts`, `serve.ts`).
- `mcp/` is the server: it passes calls on to the app over a WebSocket, and knows nothing of plans itself. `mcp/build.ts` makes the downloads into `dist/mcp` with every `npm run build`; `npm run dev` makes them when they're asked for.
