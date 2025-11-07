/*:
 * @command TryDrop
 * @text ランダムドロップ
 * @desc 指定したタグ番号のドロップ候補から装備を抽選する
 *
 * @arg TagIndex
 * @type number
 * @min 1
 * @max 10
 * @default 1
 * @text ドロップタグ番号
 *
 * @arg DropRate
 * @type number
 * @decimals 2
 * @min 0
 * @max 1
 * @default 1
 * @text 全体ドロップ率
 * @desc この確率でドロップを行う（0.0〜1.0）
 *
 * @arg RarityCommon
 * @type number
 * @decimals 2
 * @default 0.5
 * @text コモン確率
 *
 * @arg RarityUncommon
 * @type number
 * @decimals 2
 * @default 0.25
 * @text アンコモン確率
 *
 * @arg RarityRare
 * @type number
 * @decimals 2
 * @default 0.15
 * @text レア確率
 *
 * @arg RarityEpic
 * @type number
 * @decimals 2
 * @default 0.08
 * @text エピック確率
 *
 * @arg RarityLegend
 * @type number
 * @decimals 2
 * @default 0.02
 * @text レジェンド確率
 * 
/**
/**
 * @command CustomDropWeapon
 * @text 武器ドロップ
 * @desc 指定した武器を確率でドロップ（レジェンド化 + OP付き）

 * @arg WeaponId
 * @text 武器
 * @type weapon
 * @desc ドロップさせる武器

 * @arg Rate
 * @text ドロップ確率（％）
 * @type number
 * @min 0
 * @max 100
 * @default 100
 * @desc この武器がドロップする確率
 *
 /**
 * @command CustomDropArmor
 * @text 防具ドロップ
 * @desc 指定した防具を確率でドロップ（レジェンド化 + OP付き）

 * @arg ArmorId
 * @text 防具
 * @type armor
 * @desc ドロップさせる防具

 * @arg Rate
 * @text ドロップ確率（％）
 * @type number
 * @min 0
 * @max 100
 * @default 100
 * @desc この防具がドロップする確率
 */




function waitUntilMessageClearsAndThen(callback) {
  const interval = setInterval(() => {
    if (!$gameMessage.isBusy()) {
      clearInterval(interval);
      callback();
    }
  }, 10);
}

PluginManager.registerCommand("randomDrop", "TryDrop", args => {
    if ($gameParty.members().every(actor => actor.hp <= 0)) {
    console.log("☠️ 全滅中のためドロップ無効化");
    return;
  }
  if ($gameSwitches.value(6)) {
    return;
}

  const tagIndex = Number(args.TagIndex || 1);
  const dropRate = Number(args.DropRate || 1);
  const customRates = {
    common: Number(args.RarityCommon || 0.5),
    uncommon: Number(args.RarityUncommon || 0.25),
    rare: Number(args.RarityRare || 0.15),
    epic: Number(args.RarityEpic || 0.08),
    legend: Number(args.RarityLegend || 0.02),
  };

  if (window.RandomDropSystem && window.RandomDropSystem.tryDropEquipment) {
    window.RandomDropSystem.tryDropEquipment(tagIndex, dropRate, customRates);
  }
});

PluginManager.registerCommand("randomDrop", "CustomDropWeapon", args => {
    // ▼ 全滅してたら何もしない
  if ($gameParty.members().every(actor => actor.hp <= 0)) {
    console.log("☠️ 全滅中のためドロップ無効化");
    return;
  }
    const id = Number(args.WeaponId);
    const rate = Number(args.Rate);
    const baseItem = $dataWeapons[id];
    if (baseItem && Math.randomInt(100) < rate) {
        const newItem = JsonEx.makeDeepCopy(baseItem);
        newItem.etypeId = baseItem.etypeId;
        newItem._legendItemRarity = "legend";

        // 明示的に traits と params をコピー
        newItem.traits = JSON.parse(JSON.stringify(baseItem.traits || []));
        newItem.params = (baseItem.params || []).slice();

        // レジェンド処理（OP自動付加）
        if (typeof window.RandomDropSystem?.tryDropEquipment === "function") {
            const rarity = {
                name: "レジェンド",
                colorCode: 20,
                optionCount: 4,
                legendOnly: true
            };

            const affixList = [];
        // 武器タイプの判定（etypeId=1が武器、wtypeIdで細分化）
            const wandTypeIds = [1, 6]; 
            const isWandOrDagger = wandTypeIds.includes(newItem.wtypeId);

            for (let i = 0; i < rarity.optionCount; i++) {
                const bonus = Math.floor(Math.random() * 5 + 1);
                const isCrit = Math.random() < 0.5;
                if (isCrit) {
                    newItem.traits.push({ code: 22, dataId: 0, value: bonus / 100 });
                    affixList.push(`C${bonus}%`);
                } else {
                    if (isWandOrDagger) {
                        newItem.params[4] += bonus; // 魔力
                        affixList.push(`M${bonus}`); // Magic Power
                    } else {
                        newItem.params[2] += bonus; // 攻撃力
                        affixList.push(`A${bonus}`); // Attack Power
                    }
                }
            }


            const originalName = baseItem.name.replace(/\x1bC\[\d+\]/g, "").replace(/\[[^\]]+\]/g, "").trim();
            const suffix = affixList.length > 0 ? `[${affixList.join(", ")}]` : "";
            newItem.name = `\x1bC[${rarity.colorCode}]${originalName}${suffix}`;
        }
        // IDがユニークでなくても登録しておかないと装備欄に表示されない
        if (!baseItem._originalItemId) {
            newItem.id = baseItem.id;  // 必ず有効なIDを設定
            $dataWeapons[newItem.id] = newItem; // 再登録しておく
        }


        $gameParty.gainItem(newItem, 1);
        if (!newItem.etypeId) {
          if (DataManager.isWeapon(newItem)) {
            newItem.etypeId = 1;
          } else if (DataManager.isArmor(newItem)) {
            newItem.etypeId = newItem.atypeId || 2;
          } else {
            console.warn("[etypeId補完失敗] 種別不明", newItem);
            newItem.etypeId = 1;
          }
        }

        console.log(`[ドロップ] 入手：${newItem.name}${newItem.etypeId} `);
    
        waitUntilMessageClearsAndThen(() => {
        SceneManager._scene?.addLog?.(localizedLogMessage("item_obtained_message", localizedItemName(newItem))) ||
        $gameMessage.add(localizedLogMessage("item_obtained_message", localizedItemName(newItem)));
        });
    }
});

PluginManager.registerCommand("randomDrop", "CustomDropArmor", args => {
    // ▼ 全滅してたら何もしない
  if ($gameParty.members().every(actor => actor.hp <= 0)) {
    console.log("☠️ 全滅中のためドロップ無効化");
    return;
  }
    const id = Number(args.ArmorId);
    const rate = Number(args.Rate);
    const baseItem = $dataArmors[id];
    if (baseItem && Math.randomInt(100) < rate) {
        const newItem = JsonEx.makeDeepCopy(baseItem);
        newItem.etypeId = baseItem.etypeId;
        newItem._legendItemRarity = "legend";

        newItem.traits = JSON.parse(JSON.stringify(baseItem.traits || []));
        newItem.params = (baseItem.params || []).slice();

        if (typeof window.RandomDropSystem?.tryDropEquipment === "function") {
            const rarity = {
                name: "レジェンド",
                colorCode: 20,
                optionCount: 4,
                legendOnly: true
            };

            const affixList = [];
            const etypeId = baseItem.etypeId;
            for (let i = 0; i < rarity.optionCount; i++) {
                const bonus = Math.floor(Math.random() * 5 + 1);

                if (etypeId === 2) {
                    const isEvasion = Math.random() < 0.5;
                    if (isEvasion) {
                        newItem.traits.push({ code: 23, dataId: 0, value: bonus / 100 });
                        affixList.push(`E${bonus}%`);
                    } else {
                        newItem.params[3] += bonus;
                        affixList.push(`D${bonus}`);
                    }
                } else if (etypeId === 4) {
                    const isHp = Math.random() < 0.5;
                    if (isHp) {
                        newItem.traits.push({ code: 21, dataId: 0, value: (100 + bonus) / 100 });
                        affixList.push(`HP${bonus}%`);
                    } else {
                        newItem.params[3] += bonus;
                        affixList.push(`D${bonus}`);
                    }
                } else if (etypeId === 5) {
                    const isSpeed = Math.random() < 0.5;
                    if (isSpeed) {
                        newItem.params[6] += bonus;
                        affixList.push(`S${bonus}`);
                    } else {
                        newItem.params[3] += bonus;
                        affixList.push(`S${bonus}`);
                    }
                }
            }

            const originalName = baseItem.name.replace(/\x1bC\[\d+\]/g, "").replace(/\[[^\]]+\]/g, "").trim();
            const suffix = affixList.length > 0 ? `[${affixList.join(", ")}]` : "";
            newItem.name = `\x1bC[${rarity.colorCode}]${originalName}${suffix}`;
        }
                // IDがユニークでなくても登録しておかないと装備欄に表示されない
        if (!baseItem._originalItemId) {
            newItem.id = baseItem.id;  // 必ず有効なIDを設定
            $dataArmors[newItem.id] = newItem; // 再登録しておく
        }

        $gameParty.gainItem(newItem, 1);
        if (!newItem.etypeId) {
        if (DataManager.isWeapon(newItem)) {
          newItem.etypeId = 1;
        } else if (DataManager.isArmor(newItem)) {
          newItem.etypeId = newItem.atypeId || 2;
        } else {
          console.warn("[etypeId補完失敗] 種別不明", newItem);
          newItem.etypeId = 1;
        }
      }
        console.log(`[ドロップ] 入手：${newItem.name}${newItem.etypeId} `);    
        waitUntilMessageClearsAndThen(() => {
        SceneManager._scene?.addLog?.(localizedLogMessage("item_obtained_message", localizedItemName(newItem))) ||
        $gameMessage.add(localizedLogMessage("item_obtained_message", localizedItemName(newItem)));
        });
    }
});



(() => {
 

    const OPTION_TYPES = [
      {
        name: "攻撃+",
        apply: (item, bonus) => {
          item.params[2] += bonus;
          return `A${bonus}`;
        },
        for: ["weapon"]
      },
      {
        name: "クリ率+",
        apply: (item, bonus) => {
          item.traits = item.traits || [];
          item.traits.push({ code: 22, dataId: 0, value: bonus / 100 });
          return `C${bonus}%`;
        },
        for: ["weapon"]
      },
      {
        name: "回避+",
        apply: (item, bonus) => {
          item.traits = item.traits || [];
          item.traits.push({ code: 23, dataId: 0, value: bonus / 100 });
          return `E${bonus}%`;
        },
        for: ["armor:1"]
      },
      {
        name: "HP+",
        apply: (item, bonus) => {
          item.traits = item.traits || [];
          item.traits.push({ code: 21, dataId: 0, value: (100 + bonus) / 100 });
          return `HP${bonus}%`;
        },
        for: ["armor:4"]
      },
      {
        name: "素早さ+",
        apply: (item, bonus) => {
          item.params[6] += bonus;
          return `S${bonus}`;
        },
        for: ["armor:5"]
      },
      {
        name: "防御+",
        apply: (item, bonus) => {
          item.params[3] += bonus; // 防御力 param[3]
          return `D${bonus}`;
        },
        for: ["armor:1", "armor:4", "armor:5"]
      }
    ];
    

    function chooseRarity(custom) {
      const rates = custom || {
        common: 0.5, uncommon: 0.25, rare: 0.15, epic: 0.08, legend: 0.02
      };

      const rarityList = [
        { name: "コモン",    colorCode: 0,  chance: rates.common, optionCount: 0, legendOnly: false },
        { name: "アンコモン", colorCode: 3,  chance: rates.uncommon, optionCount: 1, legendOnly: false },
        { name: "レア",      colorCode: 1,  chance: rates.rare, optionCount: 2, legendOnly: false },
        { name: "エピック",  colorCode: 30, chance: rates.epic, optionCount: 3, legendOnly: false },
        { name: "レジェンド",colorCode: 20, chance: rates.legend, optionCount: 4, legendOnly: true }
      ];

      const r = Math.random();
      let acc = 0;
      for (const rarity of rarityList) {
        acc += rarity.chance;
        if (r < acc) return rarity;
      }
      return rarityList[0];
    }


    window.RandomDropSystem = {
      tryDropEquipment: function(tagIndex = 1, dropRate = 1, rarityRates = null) {
          // ▼ 全滅してたら何もしない
        if ($gameParty.members().every(actor => actor.hp <= 0)) {
          console.log("☠️ 全滅中のためドロップ無効化");
          return;
        }
        if (Math.random() >= dropRate) return;

        const rarity = chooseRarity(rarityRates);
        const tagName = `DropCandidate${tagIndex}`;
    
        const candidates = [].concat($dataWeapons, $dataArmors).filter(item => {
          if (!item || !item.meta || !item.meta[tagName]) return false;
          if (rarity.legendOnly && !item.meta.LegendOnly) return false; // レジェンドならタグ必須
          if (!rarity.legendOnly && item.meta.LegendOnly) return false; // それ以外なら除外
          return true;
        });


    
        if (candidates.length === 0) return;
    
        const baseItem = candidates[Math.floor(Math.random() * candidates.length)];
        const newItem = JsonEx.makeDeepCopy(baseItem);
        newItem.etypeId = baseItem.etypeId;

        // 明示的に元の traits と params をコピー
        newItem.traits = JSON.parse(JSON.stringify(baseItem.traits || []));
        newItem.params = (baseItem.params || []).slice();

        const affixList = [];
        const optionCount = rarity.optionCount;

        
        for (let i = 0; i < optionCount; i++) {
          const bonus = Math.floor(Math.random() * 5 + 1);

          if (DataManager.isWeapon(baseItem)) {
            const weaponTypeId = baseItem.wtypeId;

            if ([1,2,3,4,5,7,8,9,10,11,12].includes(weaponTypeId)) {
              const isCrit = Math.random() < 0.5;
              if (isCrit) {
                newItem.traits = newItem.traits || [];
                newItem.traits.push({ code: 22, dataId: 0, value: bonus / 100 });
                affixList.push(`C${bonus}%`);
                console.log('C')
              } else {
                newItem.params[2] += bonus;
                affixList.push(`A${bonus}`);
                console.log('攻')
              }
            } else if (weaponTypeId === 6) {
              const isCrit = Math.random() < 0.5;
              if (isCrit) {
                newItem.traits = newItem.traits || [];
                newItem.traits.push({ code: 22, dataId: 0, value: bonus / 100 });
                affixList.push(`C${bonus}%`);
                console.log('C')
              } else {
                newItem.params[4] += bonus;
                affixList.push(`M${bonus}`);
                console.log('魔')
              }
            }

           } else if (DataManager.isArmor(baseItem)) {
            const etypeId = baseItem.etypeId;

            if (etypeId === 2) {
              const isEvasion = Math.random() < 0.5;
              if (isEvasion) {
                newItem.traits = newItem.traits || [];
                newItem.traits.push({ code: 23, dataId: 0, value: bonus / 100 });
                affixList.push(`E${bonus}%`);
                console.log('回避')
              } else {
                newItem.params[3] += bonus;
                affixList.push(`D${bonus}`);
                console.log('防')
              }
            }
            else if (etypeId === 3) {
              // 頭：MP or 防御
              const isMp = Math.random() < 0.5;
              if (isMp) {
                newItem.traits = newItem.traits || [];
                newItem.traits.push({ code: 21, dataId: 1, value: (100 + bonus) / 100 }); // 最大MP%
                affixList.push(`MP${bonus}%`);
              } else {
                newItem.params[3] += bonus;
                affixList.push(`D${bonus}`);
              }
            }else if (etypeId === 4) {
              // 身体：HP or 防御
              const isHp = Math.random() < 0.5;
              if (isHp) {
                newItem.traits = newItem.traits || [];
                newItem.traits.push({ code: 21, dataId: 0, value: (100 + bonus) / 100 }); // HP%
                affixList.push(`HP${bonus}%`);
              } else {
                newItem.params[3] += bonus;
                affixList.push(`D${bonus}`);
              }
            }else if (etypeId === 5) {
              // 装飾品：防御 or 素早さ
              const isSpeed = Math.random() < 0.5;
              if (isSpeed) {
                newItem.params[6] += bonus; // 素早さ
                affixList.push(`S${bonus}`);
              } else {
                newItem.params[3] += bonus; // 防御力
                affixList.push(`D${bonus}`);
              }
            }
            
            
            
          }
          
        }
        
        


    
        const colorCode = rarity.colorCode;
        const suffix = affixList.length > 0 ? `[${affixList.join(", ")}]` : "";
        // 色コードと [] で囲まれた旧OP表記を削除
        const originalName = baseItem.name
          .replace(/\x1bC\[\d+\]/g, "")  // 色コード除去
          .replace(/\[[^\]]+\]/g, "")    // [〜] 部分を削除
          .trim();

        const newName = `\x1bC[${colorCode}]${originalName}${suffix}`;
        newItem.name = newName;


    
        if (!Array.isArray($gameSystem._customEquipment)) $gameSystem._customEquipment = [];
        $gameSystem._customEquipment.push(newItem);
    
        if ($dataWeapons.includes(baseItem)) {
          newItem.id = $dataWeapons.length;
          $dataWeapons.push(newItem);
        } else if ($dataArmors.includes(baseItem)) {
          newItem.id = $dataArmors.length;
          $dataArmors.push(newItem);
        }
    
        $gameParty.gainItem(newItem, 1);

        console.log(`[ドロップ] 入手：${newItem.name}${newItem.etypeId}[ドロップ] レアリティ：${rarity.name}OP数：${rarity.optionCount}[ドロップ] カラーコード：${rarity.colorCode}`);
    
        waitUntilMessageClearsAndThen(() => {
        SceneManager._scene?.addLog?.(localizedLogMessage("item_obtained_message", localizedItemName(newItem))) ||
        $gameMessage.add(localizedLogMessage("item_obtained_message", localizedItemName(newItem)));
        });
        
      }
    };
    
    const _DataManager_extractSaveContents = DataManager.extractSaveContents;
    DataManager.extractSaveContents = function(contents) {
      _DataManager_extractSaveContents.call(this, contents);
      const custom = $gameSystem._customEquipment || [];

      for (const item of custom) {
        // 安全補完：etypeIdがなければ種類から推定
        if (!item.etypeId) {
          if (DataManager.isWeapon(item)) {
            item.etypeId = 1;
          } else if (DataManager.isArmor(item)) {
            item.etypeId = item.atypeId || 2;
          } else {
            console.warn("[ドロップ復元] etypeId不明：強制的に武器扱い", item);
            item.etypeId = 1;
          }
        }

        const isWeapon = item.etypeId === 1;
        item.id = isWeapon ? $dataWeapons.length : $dataArmors.length;

        if (isWeapon) {
          $dataWeapons.push(item);
        } else {
          $dataArmors.push(item);
        }
      }
    };


    const _Window_Base_drawItemName = Window_Base.prototype.drawItemName;
    Window_Base.prototype.drawItemName = function(item, x, y, width) {
      if (!item) return;
      const iconBoxWidth = ImageManager.iconWidth + 4;
      this.resetTextColor();
      this.drawIcon(item.iconIndex, x, y);
      this.drawTextEx(item.name, x + iconBoxWidth, y, width);
    };

    const _Game_Actor_changeEquip = Game_Actor.prototype.changeEquip;
    Game_Actor.prototype.changeEquip = function(slotId, item) {
        const hpRate = this.hp / Math.max(1, this.mhp);
        _Game_Actor_changeEquip.call(this, slotId, item);
        this.setHp(Math.max(1, Math.floor(this.mhp * hpRate)));
    };
    

// 最大所持数の拡張（9999）
Game_Party.prototype.maxItems = function(item) {
    return 9999;
};

// 所持数チェック＆警告付き gainItem ラップ
const _Game_Party_gainItem = Game_Party.prototype.gainItem;
Game_Party.prototype.gainItem = function(item, amount, includeEquip) {
    const container = this.itemContainer(item);
    if (!container) return;

    const current = this.numItems(item);
    const max = this.maxItems(item);

    // 警告閾値（9000個）
    if (amount > 0 && current >= 9000 && current < max) {
        const name = item.name || "アイテム";
        $gameMessage.add(`そろそろ${name}がいっぱいになりそうだ…`);
    }

    // 加算後に上限を超える場合
    if (amount > 0 && current + amount > max) {
        const lostAmount = (current + amount) - max;
        const name = item.name || "アイテム";

        $gameMessage.add(`${name}を${lostAmount}個持ち切れなかった…`);
        amount = max - current;
    }

    if (amount !== 0) {
        _Game_Party_gainItem.call(this, item, amount, includeEquip);
    }
};

const _Game_Actor_bestEquipItem = Game_Actor.prototype.bestEquipItem;
Game_Actor.prototype.bestEquipItem = function(slotId) {
    const etypeId = this.equipSlots()[slotId];
    const items = $gameParty.equipItems().filter(item => item && item.etypeId === etypeId && this.canEquip(item));
    if (items.length === 0) return null;
    return items.reduce((a, b) => (this.calcEquipItemPerformance(b) > this.calcEquipItemPerformance(a) ? b : a));
};


})();
