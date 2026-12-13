# Third-Party Notices

This project includes third-party open source software.

## Pretendard

This extension includes the Pretendard variable font.

- Project: https://github.com/orioncactus/pretendard
- License: SIL Open Font License 1.1
- Bundled file: `fonts/PretendardVariable.woff2`
- Full license text: `LICENSES/Pretendard-OFL-1.1.txt`
- Copyright: Copyright (c) 2021, Kil Hyung-jin; includes portions attributed to Adobe, The Inter Project Authors, and The M+ FONTS Project Authors. See the full license text for details.

## D3

This extension includes `D3` v7.9.0.

- Project: https://github.com/d3/d3
- License: ISC License
- Bundled file: `src/d3.min.js`
- Full license text: `LICENSES/D3.txt`
- Copyright: Copyright 2010-2023 Mike Bostock

## Chart.js

This extension includes `Chart.js` v4.4.7.

- Project: https://github.com/chartjs/Chart.js
- License: MIT
- Bundled file: `src/chart.min.js`
- Full license text: `LICENSES/Chart.js.txt`

## html-to-image

This extension includes `html-to-image` v1.11.13.

- Project: https://github.com/bubkoo/html-to-image
- License: MIT License
- Bundled file: `src/html-to-image.min.js`
- Full license text: `LICENSES/html-to-image.txt`
- Copyright: Copyright (c) 2017-2025 W.Y.

## hls.js

This extension includes `hls.js` v1.5.20.

- Project: https://github.com/video-dev/hls.js
- License: Apache License 2.0
- License text: `LICENSES/Apache-2.0.txt`
- Copyright: Copyright (c) 2017 Dailymotion

Portions of `hls.js` are derived from the HLS library for video.js:

- Project: https://github.com/videojs/videojs-contrib-hls
- License: Apache License 2.0
- Copyright: Copyright (c) 2013-2015 Brightcove

The software is provided on an "AS IS" basis, without warranties or
conditions of any kind. See the Apache License 2.0 text for details.

## Lucide Icons

This extension includes the following Lucide SVG icons: `apple`, `archive`,
`armchair`, `arrow-big-up`, `arrow-left`, `arrow-up`, `arrow-up-down`,
`book-open`, `bookmark`, `camera`, `cat`, `check`, `chevron-down`,
`chevron-up`, `chevrons-down`, `chevrons-up`, `circle`, `circle-check`, `clock`, `cloud`,
`coffee`, `copy`, `crown`, `diamond`, `download`, `eye`, `eye-off`, `external-link`, `file-text`,
`flame`, `flask-round`, `flower`, `folder`, `funnel-x`, `gamepad-2`, `ghost`,
`gift`, `grip-vertical`, `heart`, `history`, `hourglass`, `image`, `info`,
`layout-grid`, `list`, `list-plus`, `list-video`, `loader-circle`,
`maximize-2`, `message-circle-warning`, `mic`, `monitor`, `moon`, `mountain`,
`move-diagonal-2`, `music-2`, `navigation`, `notebook-pen`, `palette`,
`panels-top-left`, `pause`, `pencil`, `pickaxe`, `picture-in-picture-2`,
`pill`, `play`, `plus`, `question-mark`, `rotate-ccw`, `rotate-cw`, `search`, `settings-2`,
`shield`, `skip-back`, `skip-forward`, `smartphone`, `smile`, `sparkles`,
`square`, `star`, `sun`, `sword`, `tag`, `ticket`, `trash-2`, `triangle`,
`trophy`, `tv`, `tv-minimal-play`, `users`, `users-round`, `volume-2`,
`volume-x`, `x`, and `zap`.

- Project: https://github.com/lucide-icons/lucide
- License: ISC License
- License text: `LICENSES/Lucide.txt`
- Copyright: Copyright (c) 2026 Lucide Icons and Contributors

Some Lucide icons are derived from the Feather project and are also provided
under the MIT License:

- Project: https://github.com/feathericons/feather
- License: MIT License
- Copyright: Copyright (c) 2013-present Cole Bemis

The software is provided on an "AS IS" basis, without warranties of any kind.
See the Lucide license text for details.

## Coloris

This extension includes Coloris v0.25.0.

- Project: https://github.com/mdbassit/Coloris
- License: MIT License
- License text: `LICENSES/Coloris.txt`
- Copyright: Copyright (c) 2021 Mohammed Bassit

The software is provided on an "AS IS" basis, without warranties of any kind.
See the Coloris license text for details.

## ONNX Runtime Web

This extension includes ONNX Runtime Web v1.31.1 (WebGPU/WASM build) to run the built-in chat reading voice on the user's computer.

- Project: https://onnxruntime.ai/
- License: MIT License
- Bundled files: `src/vendor/onnxruntime-web/ort.webgpu.min.mjs`, `src/vendor/onnxruntime-web/ort-wasm-simd-threaded.asyncify.mjs`, `src/vendor/onnxruntime-web/ort-wasm-simd-threaded.asyncify.wasm`
- License text: `LICENSES/onnxruntime-web.txt`
- Copyright: Copyright (c) Microsoft Corporation

## Supertonic 3 (downloaded on demand, not bundled)

The built-in chat reading voice uses a modified copy of the Supertonic 3 text-to-speech model. The model is not included in this package; it is downloaded from Hugging Face (https://huggingface.co/lirpa62/Supertonic-3-int8_for_Chzzk-Platter) only after the user agrees in the download dialog, and it runs only on the user's computer.

- Original model: https://huggingface.co/supertone-oss-archive/supertonic-3 (Copyright (c) 2026 Supertone Inc.)
- License: BigScience OpenRAIL-M, including the use-based restrictions in Attachment A
- License text: `LICENSES/Supertonic3-OpenRAIL-M.txt`
- Changes: float32 weights are stored as per-channel int8 (computation stays float32), and the settings, character table and 10 preset voice styles are merged into one JSON file. Each modified model file carries a `modification_notice` metadata entry, and the model card on Hugging Face describes the changes.
