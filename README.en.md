# Export Design Archive File

[中文](./README.md)

## Plugin Introduction

This is a batch export plugin specifically designed for EasyEDA, supporting the bulk export of design resources such as project files, component libraries, and package libraries. The extension is particularly suitable for offline client users, enabling convenient export of design resources as local files for backup or migration.

## Main Features

The plugin provides the following export functions:

### 🔧 Export Project Archive

Project export shares `iframe/export-project-archive.html` across V2/V3/V4. `legacyFileFormat` selects `.epro` for V2 and `.epro2` for V3/V4. Version 2.11.14 only updates the reference layout and window size; project selection and export logic remain unchanged.

-   Export all projects under the specified owner in bulk
-   Supports version-adaptive formats
-   Export without opening the project
    ![img.png](images/img.png)

### 📦 Export Device Archive

-   Batch export devices from the library
-   Supports version-adaptive format
-   Supports paginated export, with the option to set the number of records exported per batch
    ![img_1.png](images/img_1.png)

#### Device archive output (EDA V3/V4)

Since 2.11.13, V4 calls the official lib_Device.search with 100 items per request and assembles the requested export page, preserving export batch size and start-page semantics across search-page boundaries. On V4.1.19, the tested team library rejects a 2000-item search with SDK Error message [object Object], while a 100-item request returns 64 devices. This occurs before library merging. V2/V3 logic is unchanged.

Since 2.11.12, the independent V3/V4 pages follow the reference layout with export range, export settings and output options, followed by Cancel and Export. Cancel closes the iframe through the official SDK and is disabled while exporting. Quantity advice, starting-page help and the bottom explanation are removed; progress and status remain. The V2 page is unchanged.

Quality status after 2.11.11 isolation: the scanner covers 11 business sources and reports one unapproved file-size issue plus three duplicate blocks in the new V4 page. The seven existing approved exceptions remain unchanged. Independent version maintenance is retained; this scan is not a pass.

Since 2.11.11, device archive export opens separate V2, V3 and V4 HTML pages. V3 and V4 keep independent markup, styles and export logic, with their own fixed editor major and elibz2 format. Neither page falls back to V2. The V4 page starts from the existing implementation; its export issues are not addressed in this release. C-number export retains its existing shared V2/V3 page and separate V4 page.

Native batch export verification (2026-11-10): the official signature accepts string | Array<string>. An empty result is not evidence that arrays are unsupported. Official SDK template HEAD: f83525eb54f86f131cf90780ed3fa0237dbb75aa. V3.2.209 loads pro-api/0.3.59.1ca9efb5 and pro-ui/3.2.198.2800f583. Its wrapper passes the entire deviceUuid to a single-device getDevice precheck and returns on failure before reaching the array-capable native exporter. Single UUID succeeds while a same-library UUID array returns undefined. The official wrapper needs correction; the plugin should save native output unchanged, without calling internal exporters. A separate missing record delimiter in the old handcrafted merge is corrected in 2.11.8 and covered by regression tests; successful import remains unverified.

Since 2.11.6, page-specific JavaScript and CSS live in each HTML page’s `<script>` and `<style>`, organized into user actions, filters and tables, export and data processing, and initialization. The device archive page contains pagination and library merging; the device list contains dropdowns, filters and tables; the V4 C-number page contains lookup and export. Only genuinely shared legacy code remains separate: `iframe/js/legacy-common.js`, `iframe/js/legacy-library-archive.js` and `iframe/css/legacy-export.css`. Define the data helpers before invoking page initialization and preserve that execution order when editing.

Run the quality scanner with `iframe` as its root and the configuration in that directory. It scans eight HTML pages, two shared JS files and one shared CSS file; only three third-party minified libraries are excluded. `.web-quality-exceptions.json` records seven explicitly approved exceptions: four dropdown-positioning writes and file-size exceptions for the device archive, V4 C-number export and device list HTML pages. Each matches an exact line and hash and expires on 2027-11-09. Recheck the expressions after moving code; do not broaden the exceptions. Regression tests use `build/page-source.cjs` to load the real inline scripts or algorithm blocks from HTML.

Since 2.11.4, library options render in batches of at most 50, yielding to the event loop between batches. The selector shows progress and stays disabled until loading finishes. The SDK still fetches all libraries in one request; this is incremental rendering, not API pagination or list virtualization. All options remain in the selector after loading.

Since 2.11.3, merged export converts cross-window file buffers into the export iframe's Uint8Array before loading them with JSZip. This prevents failures caused by cross-realm type checks. Validate this path inside the actual export iframe as well as through the main-window API.

Since 2.11.7, V3 merged export retrieves devices individually through the official SDK, skipping UUID-array export, which returned no file during the V3.2.209 test. It writes all symbols before all footprints, matching the native V3 sample, and preserves both consecutive DOCHEAD records, fields, delimiters and line endings within each document. Since 2.11.10, shared-document comparison ignores generated DOCHEAD client/updateTime/version fields, line endings and optional record terminators, while retaining the first original document unchanged. Actual content conflicts or missing indexed documents stop generation. Other editor versions still prefer the SDK batch output.

Since 2.11.9, merged export preserves the source editVersion without blocking export based on that marker or claiming an SDK conversion is required. The marker alone does not establish import compatibility. Both actual samples contain an .elibu and device2.json, so the .elibz2 extension alone does not establish compatibility. The native sample has 9 devices/9 symbols/9 footprints with editVersion 3.2.199. The old merged sample has 364 devices/364 symbols/106 footprints with editVersion 4.1.42.ac62ce93 throughout. These differences alone do not establish the exact import failure.

Run build/test-v3-archive-format.cjs for native ordering, exact record preservation, deduplication, source version preservation without blocking export and missing-document checks. Nine devices were retrieved from the real V3.2.209 SDK and rebuilt using this implementation; actual import validation remains with the user. Structural checks must not be reported as a successful import.

-   Leave **Merge into one library file** unchecked for one .elibz2 per device, packaged in a ZIP per page. Category folders remain available.
-   Check it to save all devices in the export range into a single .elibz2 without an outer ZIP. Category folders are disabled in this mode.
-   **Export all devices** collects all pages before generating one file. Otherwise, only matching devices on the specified page are exported. Batch size controls retrieval pagination, not the number of merged output files.
-   Individual retrieval reports device counts; final compression shows a waiting state. SDK batch export has no per-device percentage callback.

### 📋 Export Device List

-   Export the detailed list of the device library
-   Supports exporting in Excel format
-   After editing the list, you can batch refresh device parameters using the built-in batch component creation feature in the editor
    ![img_2.png](images/img_2.png)

### 🔌 Export Footprint Archive

-   Batch export of encapsulated library resources
-   Supports exporting by library category
-   The number of exports per session can be set (maximum 2000)
-   Supports both paginated export and full export modes
-   Facilitates backup and sharing of encapsulated libraries
    ![img_3.png](images/img_3.png)

### 🏷️ Export Device Archive (Based on LCSC Part No.)

-   Export components based on LCSC Mall part numbers
-   Supports version-adaptive format
-   Facilitates correspondence with the LCSC component library
    ![img_4.png](images/img_4.png)

2.11.15 UI maintenance: the footprint HTML removes the format explanation and updates layout without changing the shared legacy exporter. The V4 C-number page adds the reference layout, unique count, result card and progress percentage, with a 1000-valid-number input limit. Unmatched numbers remain separately available; the device-list page is unchanged.

2.11.16 updates the device-list layout to the reference: library loading toolbar, filter card, result table, pagination and bottom-right export action. Placeholder columns appear before loading; loaded data uses its actual headers. Filtering and export data are unchanged. The four approved dropdown-positioning expressions remain unchanged; their exception line numbers track the moved source.

2.11.18 incorporates the upstream 2.10.4 device-list fix: Supplier Part and Part Number use independent attributes instead of duplicating the supplier identifier. CHANGELOG entries describe user-visible changes and fixes.
