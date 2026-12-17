import { App } from "./modules/App";
import { registerAqueductModifier } from "./modules/modifier/Aqueduct";
import { registerItemModifier } from "./modules/modifier/Item";
import { getLanguage, initLanguage, setLanguage, translatePage } from "./modules/i18n";
import { initSkins } from "./modules/Skins";
import { initSaveAnalysis } from "./modules/savegame/SaveAnalysisController";

document.addEventListener("DOMContentLoaded", () => {
    initLanguage();
    initSkins();
    translatePage();

    const langToggle = document.getElementById("lang-toggle");
    if (langToggle) {
        langToggle.textContent = getLanguage() === "zh" ? "English" : "中文";
        langToggle.addEventListener("click", () => {
            setLanguage(getLanguage() === "zh" ? "en" : "zh");
            window.location.reload();
        });
    }

    initSaveAnalysis();

    registerAqueductModifier();
    registerItemModifier();
    const app = App.getInstance();
    app.initialize();
});
