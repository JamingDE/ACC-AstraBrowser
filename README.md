# Astra Browser V11

The ACC connects only to the Astra host. Render runs Chromium, handles navigation and input, draws the controls, and combines them with the current page into one 720 × 528 JPEG. The Lua client forwards taps and text and displays the returned image. A temporary Minecraft input field handles pairing and typing. Audio is optional and uses a separate same-host MP3 stream.

## Set up the display

1. Place [astra_browser_v11.json](astra_browser_v11.json) in the client or server `shared_graphs/` folder. Use a fresh ACC or back up its current graph first.
2. In Gadgets and Gizmos 2.2.4 load **Astra Browser V11** from Shared Graphs. Bind **Astra | Select ACC Display** to the 4 × 3 display and apply the graph. Use the widget source. Bind Smart Glasses for connection messages. No tablet is required.
3. Allow outbound WebSocket (WSS) and HTTPS to the Astra host from the Minecraft server. The default 256 KiB transfer limit is sufficient. Keep local network access disabled.
4. Tap the center input and paste the private existing 48-character V10 key. Pair in private on a trusted Minecraft server. V9 keys are separate. On a cold start, retry after the service wakes up.
5. Tap the address bar at the top and then the temporary center field. Submit a public HTTPS URL, DuckDuckGo keywords, `web Minecraft` for Wiby, or `wiki Minecraft`. For long addresses submit successive chunks prefixed with + and the final one prefixed with =. Each submission is limited to 64 characters including the prefix.

## Physical keyboard

After pairing, right-click the ACC block with an empty hand without holding Umschalt. The glasses should show **Keyboard on**. The display itself cannot start controller mode. If you already entered input mode before loading the graph, exit with Esc and enter again.

Tap the address bar or a page field and type. Supported keys include letters (German QWERTZ), the number row, Leertaste, Rücktaste, Entf and Eingabe. Hold Umschalt for uppercase letters. Browser text goes through the shared Minecraft server. Use Esc to return to Minecraft controls. The graph reserves the typing keys while controller mode is active, including movement and inventory bindings. Use a dedicated ACC.

Outside controller mode the center field opens for the address bar or **Type**. Use that field for pasting, punctuation and long addresses. The V11 graph works with your existing V10 pairing key and saved profile. Stop the previous client first. Only one V11 display session can be connected at a time.

## Controls

- Tap the page to click. The vertical position snaps to a 12-pixel band. For small targets choose **More → Aim**, tap the target, adjust with **-Y** or **+Y**, then press **Click**. Toggle Aim off to return to direct clicks.
- Click a page field, choose **Type**, then use the center field. **Enter**, **Tab** and **Del** send Enter, Tab and Backspace. **Up** and **Down** scroll at the pointer.
- **More → Frame** refreshes a screenshot. **Live** starts automatically and targets a capture every 400 ms. It pauses after 90 seconds without input. Tap Live to resume. Identical frames are skipped and clicks trigger a fresh capture. Actual performance depends on the site, server load and Minecraft tick rate. Expect slow refresh on complex pages and public search engines that sometimes refuse cloud-hosted traffic.
- **Radio** opens the station picker and Radio Garden link. Use **Audio** and **Test tone** to check playback. Streams and codecs vary by station.
- **Stop** saves and disconnects. Reconnect with the same key to restore the page and profile. **More → Clear data** followed by typing `CLEAR` erases the shared profile.

## Session limits

One V10 key controls one shared profile. The host saves cookies, local storage and the last page address. It reopens that address after a disconnect. Unsaved forms, tabs, session storage, scroll position and history are not restored. The browser closes after five idle minutes. The encrypted profile expires 30 days after its last write. Render's free Key Value instance holds it in memory separately from the browser service. A store restart, upgrade or deletion can lose it. Sites can expire their own cookies.

The display is shared. Anyone with controller access may see the page or use the signed-in session. Text entries are sent through the Minecraft server. Avoid private mail, passwords, payments and sensitive sessions. Never publish the key.

## Hosting

Deploy the Dockerfile and use /healthz for readiness. Set ASTRA_STORE to the internal Redis-compatible URL for a same-region private store. Generate a 24-byte random key as 48 lowercase hex characters. Set V10_KEY_HASH to the SHA-256 hex digest of the ASCII key without a newline. A different key cannot decrypt an old profile. Clear the old profile before rotating the key. ASTRA_KEY_HASH is reserved for the legacy V9 endpoint and must be set separately for the current readiness check. V9 cannot open the V10 profile. Deploys are manual. If self-hosting, replace the Lua service URL in both graph copies.
