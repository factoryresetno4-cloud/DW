// ★ オプションウィンドウに追加
const _Window_Options_addGeneralOptions = Window_Options.prototype.addGeneralOptions;
Window_Options.prototype.addGeneralOptions = function() {
    _Window_Options_addGeneralOptions.call(this);
    this.addCommand("Language", "language");
};

// 言語選択用の表示マップ
const LANGUAGE_LABELS = {
    "ja": "日本語",
    "en": "English",
    "zh": "简体中文"
};

const LANGUAGE_ORDER = ["ja", "en", "zh"]; // 言語の切り替え順


// ★ デフォルト値
const _Game_System_initialize = Game_System.prototype.initialize;
Game_System.prototype.initialize = function() {
    _Game_System_initialize.call(this);
    this._language = this._language || "ja";  // 初期は日本語
};

// ★ オプション用 getter/setter
ConfigManager.language = "ja";

const _ConfigManager_makeData = ConfigManager.makeData;
ConfigManager.makeData = function() {
    const config = _ConfigManager_makeData.call(this);
    config.language = this.language;
    return config;
};

const _ConfigManager_applyData = ConfigManager.applyData;
ConfigManager.applyData = function(config) {
    _ConfigManager_applyData.call(this, config);
    this.language = config.language || "ja";
    applyLanguageToTextManager();
};

// ★ 値変更時の処理
const _Window_Options_statusText = Window_Options.prototype.statusText;
Window_Options.prototype.statusText = function(index) {
    const symbol = this.commandSymbol(index);
    if (symbol === "language") {
        return LANGUAGE_LABELS[ConfigManager.language] || "Unknown";
    }
    return _Window_Options_statusText.call(this, index);
};

const _Window_Options_processOk = Window_Options.prototype.processOk;
Window_Options.prototype.processOk = function() {
    const index = this.index();
    const symbol = this.commandSymbol(index);
    if (symbol === "language") {
        let current = LANGUAGE_ORDER.indexOf(ConfigManager.language);
        ConfigManager.language = LANGUAGE_ORDER[(current + 1) % LANGUAGE_ORDER.length];
        SoundManager.playCursor();
        applyLanguageToTextManager();
        this.redrawItem(index);
    } else {
        _Window_Options_processOk.call(this);
    }
};

function getLangText(key) {
    const lang = ConfigManager.language || "ja";
    const entry = LangData[key];  // ← ここを LanguageDictionary → LangData に
    return entry ? (entry[lang] || entry["ja"]) : `[${key}]`;
}


let LangData = {};

function loadLanguageData(path, onLoad) {
    const xhr = new XMLHttpRequest();
    xhr.open("GET", path);
    xhr.overrideMimeType("application/json");
    xhr.onload = () => {
        if (xhr.status < 400) {
            LangData = JSON.parse(xhr.responseText);
            if (onLoad) onLoad();
        } else {
            console.error("言語データ読み込み失敗:", path);
        }
    };
    xhr.onerror = () => console.error("XHRエラー:", path);
    xhr.send();
}

const _Scene_Boot_initialize = Scene_Boot.prototype.initialize;
Scene_Boot.prototype.initialize = function() {
    _Scene_Boot_initialize.call(this);
    loadLanguageData("data/lang.json", () => {
        applyLanguageToTextManager(); // 言語データ読み込み後に反映
    });
};

function localizedItemName(item) {
    const lang = ConfigManager.language || "ja";
    const rawName = item.name || "";

    // 色コードだけ抽出
    const colorMatch = rawName.match(/\x1bC\[\d+\]/);
    const colorCode = colorMatch ? colorMatch[0] : "";

    let name = rawName;

    if (lang === "en" && item.meta.name_en) name = item.meta.name_en;
    else if (lang === "zh" && item.meta.name_zh) name = item.meta.name_zh;

    return colorCode + name.replace(/\x1bC\[\d+\]/g, ""); // 重複除去
}


function localizedItemDescription(item) {
    const lang = ConfigManager.language || "ja";
    if (lang === "en" && item.meta.desc_en) return item.meta.desc_en;
    if (lang === "zh" && item.meta.desc_zh) return item.meta.desc_zh;
    return item.description;
}


const _Window_ItemList_drawItemName = Window_ItemList.prototype.drawItemName;
Window_ItemList.prototype.drawItemName = function(item, x, y, width) {
    if (item) {
        const name = localizedItemName(item);
        console.log("表示名:", name);
        const iconBoxWidth = ImageManager.iconWidth + 4;
        this.resetTextColor();
        this.drawIcon(item.iconIndex, x, y);
        this.drawText(name, x + iconBoxWidth, y, width - iconBoxWidth);
    }
};;

const _Window_Help_setItem = Window_Help.prototype.setItem;
Window_Help.prototype.setItem = function(item) {
    if (item) {
        this.setText(localizedItemDescription(item));
    } else {
        this.setText("");
    }
};

window.localizedSkillName = function(skill) {
    const lang = ConfigManager.language || "ja";
    if (lang === "en" && skill.meta.name_en) return skill.meta.name_en;
    if (lang === "zh" && skill.meta.name_zh) return skill.meta.name_zh;
    return skill.name;
};

window.localizedSkillDescription = function(skill) {
    const lang = ConfigManager.language || "ja";
    if (lang === "en" && skill.meta.desc_en) return skill.meta.desc_en;
    if (lang === "zh" && skill.meta.desc_zh) return skill.meta.desc_zh;
    return skill.description;
};


const _Window_SkillList_drawItemName = Window_SkillList.prototype.drawItemName;
Window_SkillList.prototype.drawItemName = function(skill, x, y, width) {
    if (skill) {
        const iconBoxWidth = ImageManager.iconWidth + 4;
        this.resetTextColor();
        this.drawIcon(skill.iconIndex, x, y);
        this.drawText(localizedSkillName(skill), x + iconBoxWidth, y, width - iconBoxWidth);
    }
};

window.localizedActorName = function(actor) {
    if (!actor) return "";

    const data = actor.actor ? actor.actor() : actor; // Game_Actor なら .actor()、そうでなければそのまま
    if (!data || !data.meta) return actor.name();

    const lang = ConfigManager.language || "ja";
    if (lang === "en" && data.meta.name_en) return data.meta.name_en;
    if (lang === "zh" && data.meta.name_zh) return data.meta.name_zh;
    return actor.name();
};




const _Game_Actor_name = Game_Actor.prototype.name;
Game_Actor.prototype.name = function() {
    const lang = ConfigManager.language || "ja";
    if (lang === "en" && this.actor().meta.name_en) return this.actor().meta.name_en;
    if (lang === "zh" && this.actor().meta.name_zh) return this.actor().meta.name_zh;
    return _Game_Actor_name.call(this);
};

Game_Actor.prototype.className = function() {
    const baseClass = this.currentClass();
    const lang = ConfigManager.language || "ja";
    if (lang === "en" && baseClass.meta.name_en) return baseClass.meta.name_en;
    if (lang === "zh" && baseClass.meta.name_zh) return baseClass.meta.name_zh;
    return baseClass.name;
};

const _Game_Enemy_name = Game_Enemy.prototype.name;
Game_Enemy.prototype.name = function() {
    const lang = ConfigManager.language || "ja";
    const enemy = this.enemy();
    if (enemy.meta[`name_${lang}`]) {
        return enemy.meta[`name_${lang}`];
    }
    return _Game_Enemy_name.call(this);
};

window.localizedSkillLogText = function(skill) {
    const lang = ConfigManager.language || "ja";
    if (lang === "en" && skill.meta.LogText_en) return skill.meta.LogText_en;
    if (lang === "zh" && skill.meta.LogText_zh) return skill.meta.LogText_zh;
    return skill.meta.LogText_ja || skill.meta.LogText || ""; // fallback
};

window.applyTermsToTextManager = function() {
    const lang = ConfigManager.language || "ja";
    const terms = LangData.terms;

    if (terms?.commands?.[lang]) {
        TextManager.commands = terms.commands[lang];
    }
    if (terms?.params?.[lang]) {
        TextManager.params = terms.params[lang];
    }
    if (terms?.basic?.[lang]) {
        TextManager.basic = terms.basic[lang];
    }
    // メッセージも個別に上書き可
    if (terms?.messages?.[lang]) {
        Object.assign(TextManager, terms.messages[lang]);
    }
}

function getLangTextChoice(key) {
  const lang = ConfigManager.language || "ja";
  return LangChoiceShop[key]?.[lang] || key;
}

const LangChoiceShop = {
  shop_inn: {
    ja: "宿屋",
    en: "Inn",
    zh: "旅馆"
  },
  shop_weapon: {
    ja: "武器屋",
    en: "Weapon Shop",
    zh: "武器店"
  },
  shop_armor: {
    ja: "防具屋",
    en: "Armor Shop",
    zh: "防具店"
  },
  shop_item: {
    ja: "道具屋",
    en: "Item Shop",
    zh: "道具店"
  },
  party_formation: {
    ja: "パーティ編成",
    en: "Party",
    zh: "队伍编成"
  },
  leave: {
    ja: "出る",
    en: "Leave",
    zh: "离开"
  },
  launch_ship: {
  ja: "船を出す",
  en: "Launched ship",
  zh: "船出現"
},
};


window.applyLanguageToTextManager = function() {
    TextManager.item = getLangText("item");
    TextManager.weapon = getLangText("weapon");
    TextManager.armor = getLangText("armor");
    TextManager.keyItem = getLangText("keyItem");
    TextManager.intro = getLangText("intro");
    TextManager.attack = getLangText("attack");
    TextManager.guard = getLangText("guard");
    TextManager.equip = getLangText("equip");
    TextManager.status = getLangText("status");
    TextManager.skill = getLangText("skill");
    TextManager.fast_travel = getLangText("fast_travel");
    TextManager.options = getLangText("options");
    TextManager.close_menu = getLangText("close_menu");
    TextManager.buy = getLangText("buy");
    TextManager.sell = getLangText("sell");
    TextManager.newGame = getLangText("newGame");
    TextManager.loadGame = getLangText("loadGame");
    TextManager.save = getLangText("save");
    TextManager.gameEnd = getLangText("gameEnd");
    TextManager.depart = getLangText("depart");
    TextManager.current_party = getLangText("current_party");
    TextManager.noChargeThankYou = getLangText("noChargeThankYou");
    TextManager.weaponShop_noStock = getLangText("weaponShop_noStock");
    TextManager.armorShop_noHope = getLangText("armorShop_noHope");
    TextManager.allDeadMessage = getLangText("all_dead_message");
    TextManager.enterCavePrompt = getLangText("enterCavePrompt");
    TextManager.kacyRecruitLine = getLangText("kacyRecruitLine");
    TextManager.dungeonRewardExplanation = getLangText("dungeonRewardExplanation");
    TextManager.elioRecruitLine = getLangText("elioRecruitLine");
    TextManager.enterCave2Prompt = getLangText("enterCave2Prompt");
    TextManager.enterSanctuaryPrompt = getLangText("enterSanctuaryPrompt");
    TextManager.rudraRecruitLine = getLangText("rudraRecruitLine");
    TextManager.enterOasisPrompt = getLangText("enterOasisPrompt");
    TextManager.prishaRecruitLine = getLangText("prishaRecruitLine");
    TextManager.enterMountainTowerPrompt = getLangText("enterMountainTowerPrompt");
    TextManager.remMorningLine = getLangText("remMorningLine");
    TextManager.enterHillTown = getLangText("enterHillTown");
    TextManager.hillTownGreeting = getLangText("hillTownGreeting");
    TextManager.enterStoneRuinsPrompt = getLangText("enterStoneRuinsPrompt");
    TextManager.roroRescueLine = getLangText("roroRescueLine");
    TextManager.enterTemplePrompt = getLangText("enterTemplePrompt");
    TextManager.hakuEnGuidanceLine = getLangText("hakuEnGuidanceLine");
    TextManager.inn = getLangText("inn");
    TextManager.enterSeasideRuins = getLangText("enterSeasideRuins");
    TextManager.restedInRuins = getLangText("restedInRuins");
    TextManager.pirateChallengeIntro = getLangText("pirateChallengeIntro");
    TextManager.pirateChallengeClear = getLangText("pirateChallengeClear");
    TextManager.enteredPiratePort = getLangText("enteredPiratePort");



    applyTermsToTextManager();
};