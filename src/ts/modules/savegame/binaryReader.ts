export const utf8 = new TextDecoder("utf-8");
export const utf16 = new TextDecoder("utf-16le");

export function readU16(data: Uint8Array, offset = 0): number {
    return data[offset]! | (data[offset + 1]! << 8);
}

export function readU32(data: Uint8Array, offset = 0): number {
    return (
        data[offset]! |
        (data[offset + 1]! << 8) |
        (data[offset + 2]! << 16) |
        (data[offset + 3]! << 24)
    ) >>> 0;
}

export function readI32(data: Uint8Array, offset = 0): number {
    return (
        data[offset]! |
        (data[offset + 1]! << 8) |
        (data[offset + 2]! << 16) |
        (data[offset + 3]! << 24)
    );
}

export function readF32(data: Uint8Array, offset = 0): number {
    return new DataView(data.buffer, data.byteOffset, data.byteLength).getFloat32(offset, true);
}

export function readU64(data: Uint8Array, offset: number): number {
    return Number(new DataView(data.buffer, data.byteOffset, data.byteLength).getBigUint64(offset, true));
}

export function readI64(data: Uint8Array, offset = 0): number {
    return Number(new DataView(data.buffer, data.byteOffset, data.byteLength).getBigInt64(offset, true));
}

export function readI64String(data: Uint8Array, offset = 0): string {
    return new DataView(data.buffer, data.byteOffset, data.byteLength).getBigInt64(offset, true).toString();
}
