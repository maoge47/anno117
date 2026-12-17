import { readU32, readU64, utf16, utf8 } from "./binaryReader";

export function readRda(data: Uint8Array): Map<string, Uint8Array> {
    if (utf8.decode(data.subarray(0, 18)) !== "Resource File V2.2") {
        throw new Error("Not an Anno 117 save game");
    }
    const files = new Map<string, Uint8Array>();
    let off = readU64(data, 784);

    while (off < data.length) {
        const flags = readU32(data, off);
        const n = readU32(data, off + 4);
        const dsize = readU64(data, off + 8);
        const next = readU64(data, off + 24);
        if (flags) {
            throw new Error(`Unexpected save game format (block flags ${flags})`);
        }

        for (let i = 0; i < n; i++) {
            const entry = off - dsize + i * 560;
            const name = utf16.decode(data.subarray(entry, entry + 520)).split("\0")[0] ?? "";
            const fileOffset = readU64(data, entry + 520);
            const size = readU64(data, entry + 528);
            files.set(name, data.subarray(fileOffset, fileOffset + size));
        }

        if (next <= off || next >= data.length) break;
        off = next;
    }

    return files;
}
