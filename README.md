# ACC Astra Browser

This first deployment tests the round trip from a display coordinate to a Chromium-rendered JPEG. Chromium runs an offline page with a JavaScript click handler. No external browsing, user accounts, audio or in-game controls are enabled yet.

## Check the display

Open [A1](https://acc-astra-browser.onrender.com/frame.jpg?x=45&y=84) and [C4](https://acc-astra-browser.onrender.com/frame.jpg?x=315&y=228). Each image should highlight the corresponding tile in mint and report the input position. The viewport is 360 × 264, with its origin at the top left. The first 48 pixels are reserved for the header.

- GET /healthz returns 200 while the calibration page is available.
- GET /frame.jpg?x=45&y=84 returns a JPEG. Use integer x from 0 to 359 and y from 48 to 263.
- HTTP 400 indicates out-of-range coordinates. HTTP 429 means a capture is in progress. Back off before retrying.

## Run locally

    docker build -t acc-astra .
    docker run --rm -p 127.0.0.1:10000:10000 acc-astra

The service reads PORT and defaults to 10000. Render deploys are manual. The public endpoint accepts only calibration coordinates. Keep secrets out of the repository and shared graphs. External navigation will require access control, isolated sessions and outbound network restrictions.
