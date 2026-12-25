# Native ESP transport provenance

- JNI adapter: mateuszsury/androidagent at 447ae6508d05c7531379afa9c3a29919addeb275, usb/native/esp_jni.c, Apache-2.0. Changed JNI class name; original security checks and MD5 verification retained. Companion PocketPal port uses manual reset; no eFuse API is exposed.
- Espressif esp-serial-flasher, Apache-2.0, upstream revision 7d89055bc88302acc7ef339ae4277b96cbc22f3b, pinned in androidagent usb/sources.json. Imported exact loader/protocol/MD5 source and headers, no eFuse burn API linked.
- mik3y/usb-serial-for-android 3.11.0, MIT, upstream revision 8e694372dee4531d140766df7af3189d3d9531c5, from the same donor (AndroidX annotation removals and BuildConfig adaptation documented in donor usb/README.md). Original source notices preserved.
- License texts packaged under assets/licenses. No GPL esptool code imported. No QEMU/Termux USB redirection code or binary imported. Physical-device validation remains pending.
