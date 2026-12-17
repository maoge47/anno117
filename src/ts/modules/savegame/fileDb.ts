import { inflate } from "pako";
import { readI32, utf8 } from "./binaryReader";

const MAGIC = new Uint8Array([8, 0, 0, 0, 253, 255, 255, 255]);
const BLUEPRINT_ICON_GUID = 501194;

export interface DbNode {
    id: number;
    /** present on tags */
    children?: DbNode[];
    /** present on attributes */
    value?: Uint8Array;
}

function isZlib(data: Uint8Array): boolean {
    return data.length >= 2 && data[0] === 0x78 && data[1] === 0xda;
}

export class FileDB {
    private readonly names = new Map<number, string>();
    readonly root: DbNode;

    constructor(raw: Uint8Array) {
        const data = isZlib(raw) ? inflate(raw) : raw;
        if (data.length < 20) {
            throw new Error("Unknown FileDB format");
        }
        const magicStart = data.length - 8;
        for (let i = 0; i < MAGIC.length; i++) {
            if (data[magicStart + i] !== MAGIC[i]) {
                throw new Error("Unknown FileDB format");
            }
        }

        const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
        const toff = view.getUint32(data.length - 16, true);
        const aoff = view.getUint32(data.length - 12, true);

        this.names.set(1, "None");
        this.names.set(0x8000, "None");

        for (const off of [toff, aoff]) {
            const n = view.getUint32(off, true);
            let p = off + 4 + 2 * n;
            for (let i = 0; i < n; i++) {
                const id = view.getUint16(off + 4 + 2 * i, true);
                let end = p;
                while (end < data.length && data[end] !== 0) end++;
                this.names.set(id, utf8.decode(data.subarray(p, end)));
                p = end + 1;
            }
        }

        const root: DbNode = { id: 0, children: [] };
        const stack: DbNode[] = [root];
        let p = 0;
        while (p < toff) {
            const size = view.getUint32(p, true);
            const nodeId = view.getUint32(p + 4, true);
            p += 8;

            if (nodeId === 0) {
                stack.pop();
                if (!stack.length) break;
            } else if (nodeId < 0x8000) {
                const node: DbNode = { id: nodeId, children: [] };
                stack[stack.length - 1]!.children!.push(node);
                stack.push(node);
            } else {
                stack[stack.length - 1]!.children!.push({
                    id: nodeId,
                    value: data.subarray(p, p + size),
                });
                p += (size + 7) & ~7;
            }
        }
        this.root = root;
    }

    name(node: DbNode): string {
        return this.names.get(node.id) ?? "None";
    }

    /** Whether an object has the in-game "planned building ready for construction" infolayer icon. */
    hasBlueprintIcon(node: DbNode): boolean {
        for (const infolayer of this.tags(node, "Infolayer")) {
            for (const icons of this.tags(infolayer, "Icons")) {
                for (const entry of icons.children ?? []) {
                    if (!entry.children) continue;
                    for (const attribute of entry.children) {
                        if (!attribute.value || this.name(attribute) !== "GUID" || attribute.value.length < 4) continue;
                        if (readI32(attribute.value, 0) === BLUEPRINT_ICON_GUID) return true;
                    }
                }
            }
        }
        return false;
    }

    tags(node: DbNode, name: string): DbNode[] {
        return (node.children ?? []).filter((child) => child.children && this.name(child) === name);
    }

    attr(node: DbNode, name: string): Uint8Array | undefined {
        return (node.children ?? []).find((child) => child.value && this.name(child) === name)?.value;
    }

    path(...names: string[]): DbNode[] {
        let nodes: DbNode[] = [this.root];
        for (const name of names) {
            nodes = nodes.flatMap((node) => this.tags(node, name));
        }
        return nodes;
    }
}
