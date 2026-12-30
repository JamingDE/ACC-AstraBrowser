# Astra Browser V9

A shared Chromium session for the Gadgets and Gizmos 2.2.4 Advanced Control Computer. The ACC sends input over HTTPS. Chromium renders JavaScript and CSS on the server and returns a 360 × 204 JPEG. The surrounding toolbars fill a 360 × 264 display. The audio button starts a separate mono MP3 stream.

## Minecraft setup

1. Save [astra_browser_v9.json](astra_browser_v9.json) in the client instance's `shared_graphs/` directory. A server admin can put the same file in the server's `shared_graphs/` directory instead. Keep the key out of both directories.
2. Use a fresh ACC or back up its existing graph. Loading a shared graph replaces the current graph. Link a 4 × 3 ACC Display and bind Smart Glasses to the ACC. No tablet is needed.
3. In the ACC shared graph list select **Astra Browser V9** and load it. Bind **Astra | Select ACC Display** to the linked screen, apply the graph and select the widget source on the display. The glasses show status and pointer coordinates.
4. The Minecraft server needs outbound HTTPS access to the Render service and Lua HTTP enabled. Keep private network access disabled. Normal 256 KiB HTTP limits are sufficient.
5. In **Search**, submit your private 24-character pairing key. A grid should appear. Tap a tile to verify the display alignment. Immediately replace the input with a website such as `www.wikipedia.org`. The input can retain its previous value, so pair in private and use only on a trusted server.

## Controls

| Control | Action |
| --- | --- |
| Search | Enter a public HTTPS URL, a bare domain, DuckDuckGo keywords, `web Minecraft` for Wiby results, or `wiki Minecraft`. For long URLs submit chunks prefixed with + and the final chunk prefixed with =. Each submission is limited to 64 characters including the prefix. |
| Page | Tap to click. The horizontal position comes from a slider. The vertical position snaps to a 12-pixel band. |
| Tap / Aim | Toggle aiming. In Aim mode tap to position, adjust with -Y or +Y in 3-pixel steps, then press Click. |
| Type | Click a field first. Type inserts text. Enter submits, Tab moves focus, Del acts as Backspace. |
| Up / Down | Scroll at the pointer. The top arrows navigate history. |
| Frame / Live | Fetch one screenshot or poll every 10 ticks while available. Live pauses after 180 polls without input. Actual refresh rate depends on page and server load. |
| Radio | Open a lightweight station picker with a Radio Garden globe link. Try FIP, BBC World Service or a Radio Browser directory search. |
| Audio / Mute | Start or stop the ACC audio stream. Use Radio → Audio → Test tone to check the sound path. Station availability, codecs and regional restrictions vary. |
| Stop | Request session closure, stop local sound and clear the graph's runtime key. Replace any sensitive text left in the text controls separately. |

The free host can take time to wake up. Retry with **Frame** after a cold start. A session closes after five minutes without browser commands. Reopen the URL if the grid returns. Heavy sites may time out. Some sites reject cloud addresses or unsupported browsers. Search providers can block queries. If DuckDuckGo returns its home page, try the web or wiki prefix. This is a low-frame-rate remote display with separate audio. Smooth video and synchronized livestreams are outside its practical limits.

## Hosting

Deploy the Dockerfile as a single Render web service. Set the health check to `/healthz`. Generate 12 random bytes as 24 lowercase hex characters, store the key privately, and set `ASTRA_KEY_HASH` to the lowercase SHA-256 hex digest of the 24 ASCII characters without a newline. Redeploy after rotation. For a different service URL, replace the Lua base URL in both graph copies. The graph in this repository uses the original deployment and does not contain a key.

One service has one shared browser. Anyone with the key can control it. People with access to the display, controller, game traffic or server may see inputs, audio and pages. Avoid passwords, mail, payment details and private sessions. The browser uses a local HTTPS CONNECT proxy restricted to public IPv4 addresses on port 443. Run it in an isolated environment without other credentials or trusted internal services. Do not expose it as a public browser.
