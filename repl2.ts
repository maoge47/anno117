import { readFile } from "node:fs/promises";

readFile("./src/assets/productions/tunics.json", "utf8").then((content) => {
    const node = JSON.parse(content);
    console.log(node);
});
