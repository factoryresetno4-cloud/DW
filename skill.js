
// CustomSkillPlugin.js - スキル使用・対象選択処理をまとめたプラグイン
/*:
 * @help
 * <Range:melee> 近接単体
 * <RangeArea:X>　縦一列
 * <RangeArea:Y>　横一列
 * <RangeArea: 1> 範囲
 * <RangeArea: 2>
 * <RangeArea: 3>
 * <Repeat:2> 繰り返し
 * <LogText:連撃の構えをとった！>
﻿
 */
const _Game_Actor_canUse = Game_Actor.prototype.canUse;
Game_Actor.prototype.canUse = function(item) {
    const base = _Game_Actor_canUse.call(this, item);
    if (!base) return false;

    // アイテムだけ UsableBy をチェックする（ここが重要！）
    if (DataManager.isItem(item) && item.meta?.UsableBy) {
        const allowed = item.meta.UsableBy.split(',').map(s => Number(s.trim()));
        const ok = allowed.includes(this.actorId());
        console.log(`[UsableBy] ${item.name} -> ${this.name()} (${this.actorId()}): ${ok}`);
        return ok;
    }

    return true;
};



Game_Action.prototype.getItemElements = function() {
    const item = this.item();
    if (item && item.damage) {
        return item.damage.elementId > 0
            ? [item.damage.elementId]
            : this.subject().attackElements();
    }
    return [];
};
﻿
window.parseRangeArea = function(note) {
    const match = note.match(/<RangeArea\s*:\s*(\w+)>/i);
    if (!match) return null;
    const val = match[1];
    if (["X", "Y"].includes(val.toUpperCase())) return { type: val.toUpperCase() };
    const radius = parseInt(val);
    if (!isNaN(radius)) return { type: "circle", radius };
    return null;
};
﻿
window.getRangeAreaTargets = function(center, allTargets, areaTag) {
    if (!center || center._gridX == null || center._gridY == null) {
        console.warn("[WARNING] centerTarget座標不正", center);
        return [];
    }
﻿
    const gx = center._gridX;
    const gy = center._gridY;
﻿
    allTargets = (allTargets || []).filter(t => t && t._gridX != null && t._gridY != null);
﻿
    if (areaTag.type === "X") {
        return allTargets.filter(t => t._gridX === gx);
    } else if (areaTag.type === "Y") {
        return allTargets.filter(t => t._gridY === gy);
    }
﻿
    const radius = areaTag.radius ?? 1;
    const offsets = [[0, 0]];
﻿
    if (radius === 1) {
        offsets.push([0, -1], [0, 1], [-1, 0], [1, 0]);
    } else if (radius === 2) {
        offsets.push(
            [0, -1], [0, -2],
            [0, 1], [0, 2],
            [-1, 0], [-2, 0],
            [1, 0], [2, 0],
            [-1, -1], [1, -1],
            [-1, 1], [1, 1]
        );
    } else if (radius === 3) {
        offsets.push(
            [0, -1], [0, -2],[0, -3],
            [0, 1], [0, 2],[0, 3],
            [-1, 0], [-2, 0],[-3, 0],
            [1, 0], [2, 0],[3, 0],
            [-1, -1], [1, -1],
            [-1, 1], [1, 1],
            [-2, -1], [2, -1],
            [-2, 1], [2, 1],
            [-1, -2], [1, -2],
            [-1, 2], [1, 2]
        );
    }
﻿
    return allTargets.filter(t =>
        offsets.some(([dx, dy]) => t._gridX === gx + dx && t._gridY === gy + dy)
    );
};
﻿
﻿
// ▼ クリティカル対応の Game_Action.makeDamageValue 拡張
(function() {
    const _makeDamageValue = Game_Action.prototype.makeDamageValue;
    Game_Action.prototype.makeDamageValue = function(target, critical) {
        const baseDamage = _makeDamageValue.call(this, target, critical);
        if (!target || target.isDead()) return baseDamage;
    
        const isCritical = Math.random() < this.subject().cri;
        if (isCritical) {
            if (!this._result) this._result = {}; // ← 追加！
            this._result.critical = true;
            return Math.round(baseDamage * 1.5);
        }
        return baseDamage;
    };
    
})();
﻿
﻿
class Window_CustomItem extends Window_Selectable {
    constructor(rect, actor) {
        super(rect);
        this._actor = actor ;
        console.log(`アクター${actor.name()}`)
        this.refresh();
        this.select(0);
        this.activate();
    }
﻿
    maxItems() {
        return this._items.length;
    }
﻿
    item() {
        return this._items[this.index()];
    }
﻿
    drawItem(index) {
        const item = this._items[index];
        const rect = this.itemRect(index);
        const num = $gameParty.numItems(item);
        const enabled = this.isEnabled(index);

        this.changePaintOpacity(enabled);
        this.drawText(`${localizedItemName(item)} x${num}`, rect.x, rect.y, rect.width, "left");
        this.changePaintOpacity(true);
    }

﻿
﻿
    refresh() {
        // 全表示（occasion=0:常時, 1:バトル中使用可）
        this._items = $gameParty.items().filter(item =>
            item && (item.occasion === 0 || item.occasion === 1)
        );

        this.contents.clear();
        for (let i = 0; i < this.maxItems(); i++) {
            this.drawItem(i);
        }
    }

﻿
    isOkEnabled() {
        const index = this.index();
        return this.isEnabled(index);
    }

    isEnabled(index) {
        const item = this._items[index];
        const actor = this._actor;
        if (!item || !actor) return false;

        if (item.meta?.UsableBySkill) {
            const skillId = Number(item.meta.UsableBySkill);
            const hasSkill = actor.isLearnedSkill(skillId);
            console.log(`[UsableBySkill] ${actor.name()} has skill ${skillId}: ${hasSkill}`);
            return hasSkill;
        }

        return actor.canUse(item);
    }


﻿
    processOk() {
        SoundManager.playOk();
        this.callHandler("ok");
        this.hide();
        this.deactivate();
    }
﻿
    processCancel() {
        SoundManager.playCancel();
        this.hide();
        this.deactivate();
        this.callHandler("cancel");
    }
}
﻿
﻿
// ▼ ターゲット選択ウィンドウ
class Window_TargetSelect extends Window_Selectable {
    constructor(rect, targets) {
        super(rect);
        console.log("[DEBUG] Window_TargetSelect constructor called");
        this._targets = targets;
        this.refresh();
        this.select(0);
        this.activate();
        this.show();
    }
﻿
    maxItems() {
        return this._targets.length;
    }
﻿
    drawItem(index) {
        const target = this._targets[index];
        console.log("[DEBUG] Drawing target: " + target.name());
        this.drawText(target.name(), 0, index * this.lineHeight(), this.contents.width);
    }
﻿
    item() {
        return this._targets[this.index()];
    }
﻿
    processOk() {
        SoundManager.playOk();
        this.callHandler("ok");
    }
﻿
    processCancel() {
        SoundManager.playCancel();
        this.callHandler("cancel");
    }
}
(() => {
    const _Window_Help_refresh = Window_Help.prototype.refresh;
    Window_Help.prototype.refresh = function() {
        this.contents.clear();
﻿
        // ★ ここで背景を不透明に塗る（例: 黒に80%不透明）
        this.contents.fillRect(0, 0, this.contents.width, this.contents.height, "rgba(0, 0, 0, 0.8)");
﻿
        _Window_Help_refresh.call(this);
    };
})();
﻿
// ▼ スキル選択ウィンドウ
class Window_CustomSkill extends Window_Selectable {
    constructor(rect, actor) {
        super(rect);
        this._actor = actor;

        this._skills = this._actor.skills().filter(skill => {
            return this._actor.canUse(skill);
        });

        this.refresh();
        this.select(0);
        this.activate();
    }

﻿
    maxItems() {
        return this._skills?.length || 0;
    }
﻿
    item() {
    return this._skills?.[this.index()];
}
//スキルウィンドウの文字
drawItem(index) {
    const skill = this._skills?.[index];
    if (!skill || !skill.name) return;
﻿
    const enabled = this._actor.canUse(skill);
    const rect = this.itemRect(index);
    this.contents.clearRect(rect.x, rect.y, rect.width, rect.height);
    this.changePaintOpacity(enabled);
    this.drawText(localizedSkillName(skill), rect.x, rect.y, rect.width, "left");
    this.changePaintOpacity(true);
}
﻿
        
refresh() {  
﻿
    this._skills = this._actor.skills().filter(skill => {
        if (!skill || !skill.name || !skill.meta) return false;
﻿
        // パッシブ判定をメモ欄のキーから確実にチェック
        const passiveKeys = ["Passive", "GiveItem", "DoubleStartItem", "DoubleCreate"];
        const hasPassiveTag = passiveKeys.some(key => skill.meta[key] != null);
﻿
        return !hasPassiveTag && this._actor.canUse(skill);
    });
﻿
    this.contents.clear();
    for (let i = 0; i < this.maxItems(); i++) {
        this.drawItem(i);
    }
}
﻿
﻿
isOkEnabled() {
    const skill = this._skills[this.index()];
    return this._actor.canUse(skill);
}
﻿
﻿
    playOkSound() {
        SoundManager.playOk();
    }
﻿
    processOk() {
        SoundManager.playOk();
        this.callHandler('ok');
        this.hide();
        this.deactivate();
        this.deselect();
    }
﻿
    processCancel() {
        SoundManager.playCancel();
        this.hide();
        this.deactivate();
        this.deselect();
        this.callHandler('cancel');
    }
}
﻿
Scene_CustomBattle.prototype.onSkillOk = function() {
    const skill = this._skillWindow.item(); // ← 修正ポイント
    const actor = this._skillWindow._actor;
﻿
    actor._lastSelectedSkillId = skill.id;
﻿
    this._selectedSkill = skill;
    this._selectedActor = actor;
﻿
    let targets = [];
    if ([1, 2, 3, 4, 5, 6].includes(skill.scope)) {
        targets = $gameTroop.aliveMembers(); // 敵
    
        const note = skill.note || "";
        const isMelee = /<Range\s*:\s*melee>/i.test(note);
        const isVertical = note.includes("<RangeArea:X>");

        if (isMelee && isVertical) {
                const valid = targets.filter(t => t._gridX != null);
                
                if (valid.length > 0) {
                    const maxX = Math.max(...valid.map(t => t._gridX));
                    targets = valid.filter(t => t._gridX === maxX);

                    const target = targets[0];
                    const gx = target._gridX;
                    const gy = target._gridY;
                    this._skillWindow.hide();
                    this._skillWindow.deactivate();
                    this._cooldown.set(actor, true);
                    this._isCommandOpen = false;
                    this.applySkillToTarget(target, gx, gy);
                    setTimeout(() => this.resetGauge(actor), 500);
                    return;
                    
                }
            }

    
        if (isMelee) {
            const valid = targets.filter(t => t._gridX != null);
            if (valid.length > 0) {
                const maxX = Math.max(...valid.map(t => t._gridX));
                targets = valid.filter(t => t._gridX === maxX);
            }
        }
    }
     else if ([7, 8].includes(skill.scope)) {
        targets = $gameParty.aliveMembers(); // 味方
    } else if ([9, 10].includes(skill.scope)) {
        targets = $gameParty.battleMembers().filter(a => a.isDead());
    } else if (skill.scope === 11) {
        targets = [actor]; // 自分
    }
﻿
    // 省略：対象の battler を targets に詰める処理...
﻿
    // 🔽 対象が1体だけなら即実行！
    if (targets.length === 1) {
        const target = targets[0];
        const gx = target._gridX;
        const gy = target._gridY;
        this._skillWindow.hide();
        this._skillWindow.deactivate();
        this._cooldown.set(actor, true);
        this._isCommandOpen = false;
        this.applySkillToTarget(target, gx, gy);
        setTimeout(() => this.resetGauge(actor), 500);
        return;
    }
﻿
﻿
    // ハイライト対象をクリア
    if (this._gridCellMap) {
        this._gridCellMap.forEach(cell => {
            cell._isSelectable = false;
            cell._onSelect = null;
            cell.bitmap.clear();
        });
    }
﻿
    // 対象の battler がいるマスに反応を設定
    targets.forEach(target => {
        const gx = target._gridX;
        const gy = target._gridY;
        const isEnemy = target.isEnemy(); // ← ツクール標準の判定
        const key = `${isEnemy ? "E" : "A"}:${gx},${gy}`;
        const cell = this._gridCellMap.get(key);
        if (!cell) return;
﻿
        cell._isSelectable = true;
        cell._onSelect = () => {
            this.applySkillToTarget(target, gx, gy);
        };
        cell.bitmap.fillRect(0, 0, 96, 96, "rgba(255, 255, 0, 0.3)");
    });
﻿
    this._skillWindow.hide();
    this._skillWindow.deactivate();
};
﻿
Game_Action.prototype.setSubject = function(subject) {
    this._subject = subject;
};

Game_Action.prototype.subject = function() {
    return this._subject || (this._subjectActorId != null ? $gameActors.actor(this._subjectActorId) : null);
};

﻿
// ▼ 対象選択のOK処理
Scene_CustomBattle.prototype.applySkillToTarget = function(centerTarget, gx, gy) {
    const actor = this._selectedActor;   
    const attacker = this._selectedActor; // これを明示的に固定！
    const originalSubject = actor;    
﻿
    const skill = this._selectedSkill; 
    var skillMpCost = skill.mpCost || 0;
﻿
    const areaTag = parseRangeArea(skill.note || "");
    // 🎯 スコープごとの対象取得
    let allTargets = (skill.scope >= 1 && skill.scope <= 6)
        ? $gameTroop.aliveMembers().filter(t => t)
        : $gameParty.aliveMembers().filter(t => t);
﻿
﻿
    let targets = areaTag
        ? getRangeAreaTargets(centerTarget, allTargets, areaTag)
        : [centerTarget];
    // 🎯 保険でここも配列化
    const finalTargets = Array.isArray(targets) ? targets : [targets];
﻿
    const isAreaRevive = skill.meta?.AreaRevive !== undefined;
﻿
if (isAreaRevive) {
    // 生存者と死亡者を両方含める（重複を避けるためSetでまとめる）
    const alive = $gameParty.aliveMembers().filter(t => t && t._gridX != null && t._gridY != null);
    const dead = $gameParty.battleMembers().filter(t => t && t.isDead() && t._gridX != null && t._gridY != null);
    allTargets = [...new Set([...alive, ...dead])];
    targets=targets&&allTargets;
} 
// 召喚魔法
const summonActorMatch = (skill.note || "").match(/<SummonActor\s*:\s*(\d+)>/i);
if (summonActorMatch) {
  const actorId = Number(summonActorMatch[1]);
  this.applySkillToTargetWithSummon(centerTarget, gx, gy);
}

        // メモタグに <CreateItem:爆弾> のような記述があれば対応
    const createMatch = (skill.note || "").match(/<CreateItem\s*:\s*(.+)>/i);
    if (createMatch) {
        const itemName = createMatch[1].trim();
        const createdItem = $dataItems.find(item => item && item.name === itemName);
        if (createdItem) {
            let amount = 1;
﻿
            // パッシブスキルに <DoubleCreate> を持っていれば2倍に
            const hasDoubleCreate = (actor._skills || []).some(id => {
                const s = $dataSkills[id];
                return s?.meta?.DoubleCreate !== undefined;
            });
            if (hasDoubleCreate) amount *= 2;
﻿
﻿
            const current = $gameParty.numItems(createdItem);
            const max = $gameParty.maxItems(createdItem);
            const actualAmount = Math.min(amount, max - current);
            if (actualAmount > 0) {
                $gameParty.gainItem(createdItem, actualAmount);
                this.addLog(localizedLogMessage("crafted_item_message", actor.name(), localizedItemName(createdItem), actualAmount));

            } else {
                this.addLog(localizedLogMessage("item_limit_message", localizedItemName(createdItem)));
            }
        } 
            this._cooldown.set(actor, true);
            this._isCommandOpen = false;
            this._gaugePaused = false;
﻿
﻿
            
            setTimeout(() => this.resetGauge(actor), 500);
﻿
            this._gridCellMap.forEach(cell => {
                cell._isSelectable = false;
                cell._onSelect = null;
                cell.bitmap.clear();
    });
        return;
    }
﻿
﻿
﻿
    targets.forEach(target => {
        console.log("対象:", target.name?.() ?? target);
        if (target && typeof target.itemCounterChance === "function") {
            console.log("反撃率:", target.itemCounterChance(skill));
        } else {
            console.warn("itemCounterChance を持っていないオブジェクトです:", target);
        }
        
﻿
            // 🛡 GuardSlash の処理
        if ((skill.note || "").includes("<GuardSlash>")) {
            const guardStateId = 2; // ガード用ステートID
            actor.addState(guardStateId);
            
        }
         const wasDead = target.isDead();
        const action = new Game_Action(actor, true);
        action.setSkill(skill.id);
﻿
        const dmg = action.makeDamageValue(target, false);   
        // ...既存のスキル効果処理のあとに
﻿
﻿
﻿
        const note = skill?.note || "";
        const match = note.match(/<Repeat\s*:\s*(\d+)>/i);
﻿
        if (match) {
const repeatCount = Math.max(1, Number(match[1]));
console.log(`🌀 ${skill.name} を ${repeatCount} 回繰り返します`);

const action = new Game_Action(actor, false);
action.setSkill(skill.id);
action.setSubject && action.setSubject(actor);

let currentTarget = Array.isArray(target) ? target[0] : target;
const preferredRow = currentTarget._gridY ?? 0;

const repeatAttack = async () => {
    for (let i = 0; i < repeatCount; i++) {
        // 生きてる敵がいなければ終了
        const aliveEnemies = $gameTroop.aliveMembers().filter(t => t._gridX != null && t._gridY != null);
        if (aliveEnemies.length === 0) break;

        // 現在のターゲットが死んだ or 無効なら次を探す
        if (!currentTarget || !currentTarget.isAlive()) {
            // まず同じ列（_gridY）で X の大きい順に探す
            let rowCandidates = aliveEnemies
                .filter(t => t._gridY === preferredRow)
                .sort((a, b) => b._gridX - a._gridX);

            // 列に敵がいなければ全体から X → Y 優先で探す
            if (rowCandidates.length === 0) {
                rowCandidates = aliveEnemies.sort((a, b) => {
                    if (b._gridX !== a._gridX) return b._gridX - a._gridX;
                    return a._gridY - b._gridY;
                });
            }

            currentTarget = rowCandidates[0];
        }

        if (!currentTarget || !currentTarget.isAlive()) break;

        const gx = currentTarget._gridX;
        const gy = currentTarget._gridY;
        const isEnemy = currentTarget.isEnemy();
        const anim = $dataAnimations[skill.animationId];

        console.log(`🌀 攻撃対象: ${gx}, ${gy}`);

        playAnimationOnGrid(this, gx, gy, isEnemy, anim);

        await CustomSkillUtils.applySkillDamage(action, currentTarget, skill, actor, this, currentTarget, true);
        await wait(100);
        await LegendItemSystem.runLegendWeaponEffects(actor, currentTarget, skill, this);
        await wait(100);
        await LegendItemSystem.runLegendArmorEffects(actor, currentTarget, skill, this);

        if ($gameTroop.isAllDead()) break;
        await wait(500);
    }
};

repeatAttack();





            }
            else{
            // 範囲魔法 (中心にだけアニメ)
            CustomSkillUtils.applySkillDamage(action, target, skill, actor, this, centerTarget, true).then(() => {
                return wait(500); // ← ここで0.3秒待つ
            }).then(() => {
                return window.LegendItemSystem.runLegendWeaponEffects(actor, target, skill, this);
            }).then(() => {
                return wait(500); // ← さらに0.3秒待つ
            }).then(() => {
                return window.LegendItemSystem.runLegendArmorEffects(actor, centerTarget, skill, this, skillMpCost);
            });
﻿
            }
       SceneManager._scene.updateDeadEnemyCleanup();
        const COUNTER_STATE_ID = 22;
﻿
// スキル効果処理が終わったあとに追加
const isAttackSkill = [1, 2].includes(skill.damage?.type);
const canBeCountered = isAttackSkill && target.isStateAffected(COUNTER_STATE_ID);
const counterRate = canBeCountered ? target.traitsPi(Game_BattlerBase.TRAIT_COUNTER) : 0;
﻿
if (Math.random() < counterRate) {
    console.log(`[反撃] ${target.name()} が ${actor.name()} に反撃（${Math.round(counterRate * 100)}%）`);
﻿
    setTimeout(() => {
        const counter = new Game_Action(target, true);
        counter.setAttack();
        counter.apply(actor);
﻿
        const animId = $dataSkills[counter.item().id]?.animationId;
        const gx = actor._gridX;
        const gy = actor._gridY;
        const key = `${actor.isEnemy() ? "E" : "A"}:${gx},${gy}`;
        const cell = this._gridCellMap?.get(key);
﻿
        if (animId && cell) {
            const dummy = new Sprite();
            dummy.x = cell.x + 48;
            dummy.y = cell.y + 48;
            this.addChild(dummy);
﻿
            const animation = new Sprite_Animation();
            animation.setup([dummy], $dataAnimations[animId], false, 0);
            this.addChild(animation);
﻿
            animation.onEnd = () => {
                this.removeChild(animation);
                this.removeChild(dummy);
            };
        }
﻿
        const counterDmg = counter.makeDamageValue(actor, false);
        actor.gainHp(-counterDmg);
        actor.startDamagePopup?.();
﻿
        this.addLog(localizedLogMessage("counter_damage_message", target.name(), actor.name(), counterDmg));
    }, 400);
}
﻿
        
        });
            const anim = $dataAnimations[skill.animationId];
            const isEnemy = centerTarget.isEnemy();
            playAnimationOnGrid(this, gx, gy, isEnemy, anim);
﻿
            const bonusHpPercent = Number(skill.meta?.BonusHpPercent || 0);
            const bonusMpPercent = Number(skill.meta?.BonusMpPercent || 0);
﻿
            if (bonusHpPercent > 0) {
                const value = Math.floor(actor.mhp * bonusHpPercent / 100);
                actor.gainHp(value);
                this.addLog?.(localizedLogMessage("percent_heal_message", actor.name(), bonusHpPercent, value));
                actor.startDamagePopup?.();
            }
﻿
            if (bonusMpPercent > 0) {
                const value = Math.floor(actor.mmp * bonusMpPercent / 100);
                actor.gainMp(value);
                this.addLog?.(localizedLogMessage("percent_mp_heal_message", actor.name(), bonusMpPercent, value));
                actor.startDamagePopup?.();
            }

            this._cooldown.set(actor, true);
            this._isCommandOpen = false;
            this._gaugePaused = false;
﻿
﻿
            
            setTimeout(() => this.resetGauge(actor), 500);
﻿
            this._gridCellMap.forEach(cell => {
                cell._isSelectable = false;
                cell._onSelect = null;
                cell.bitmap.clear();
    });
};
﻿
window.CustomSkillUtils = window.CustomSkillUtils || {};
CustomSkillUtils.skillAddsAnyState = function(skill) {
    if (!skill || !skill.effects) return false;
    return skill.effects.some(effect => effect.code === Game_Action.EFFECT_ADD_STATE);
};
﻿
﻿
Scene_CustomBattle.prototype.openSkillWindow = function(actor) {
    this._isCommandOpen = true;
    const w = 240;
    const h = Graphics.height - 160;
    const x = (Graphics.width - w) / 2;
    const y = 80;
﻿
    this._skillWindow = new Window_CustomSkill(new Rectangle(x, y, w, h), actor);
    this._skillWindow.setHandler("ok", this.onSkillOk.bind(this));
    this._skillWindow.setHandler("cancel", this.onSkillCancel.bind(this));
﻿
    this.addChild(this._skillWindow);
};
﻿
Scene_CustomBattle.prototype.openItemWindow = function() {
    this._isCommandOpen = true;
    const w = 240;
    const h = Graphics.height - 160;
    const x = (Graphics.width - w) / 2;
    const y = 80;
    const rect = new Rectangle(x, y, w, h);  // ← ここ！

    this._itemWindow = new Window_CustomItem(rect, this._selectedActor);
    this._itemWindow.setHandler("ok", this.onItemOk.bind(this));
    this._itemWindow.setHandler("cancel", this.onItemCancel.bind(this));

    this.addChild(this._itemWindow);
};

﻿
Scene_CustomBattle.prototype.onItemOk = function() {
    const item = this._itemWindow.item();
    this._selectedItem = item;
    this._selectedActor = this._currentActor;
﻿
﻿
    // RangeArea を取得（なければ単体扱い）
    const rangeArea = Number((item.note.match(/<RangeArea\s*:\s*(\d+)>/i)?.[1] || 0));
﻿
    // マスリセット
    if (this._gridCellMap) {
        this._gridCellMap.forEach(cell => {
            cell._isSelectable = false;
            cell._onSelect = null;
            cell.bitmap.clear();
        });
    }
﻿
    const isEnemyTarget = [1, 2, 3, 4, 5, 6].includes(item.scope);
    const isAllyTarget = [7, 8, 9, 10, 11].includes(item.scope);
    let candidates = [];
    
    if (isEnemyTarget) {
        candidates = $gameTroop.aliveMembers();
    } else if (isAllyTarget) {
        if ([9, 10].includes(item.scope)) {
            candidates = $gameParty.battleMembers().filter(a => a.isDead());
        } else {
            candidates = $gameParty.aliveMembers();
        }
    }

// 自動実行（対象1体）の処理
if (candidates.length === 1) {
    const candidate = candidates[0];
    this._itemWindow.hide();
    this._itemWindow.deactivate();
    this._cooldown.set(this._selectedActor, true);
    this._isCommandOpen = false;

    // アイテム実行（ゲージリセットは applyItem 内で user に対して行う）
    this.applyItemToTarget(candidate);

    this._gaugePaused = false;
    return;
}


    
    candidates.forEach(target => {
        const gx = target._gridX;
        const gy = target._gridY;
        const key = `${target.isEnemy() ? "E" : "A"}:${gx},${gy}`;
        const cell = this._gridCellMap.get(key);
        if (!cell) return;
    
        cell._isSelectable = true;
        if (rangeArea > 0) {
            cell._onSelect = () => this.applyAreaItemTo(target, rangeArea);
        } else {
            cell._onSelect = () => this.applyItemToTarget(target);
        }
    });
    
    
}
﻿
Scene_CustomBattle.prototype.onItemCancel = function() {
    this._itemWindow.hide();
    this._itemWindow.deactivate();
    this._isCommandOpen = false;
};
﻿
Scene_CustomBattle.prototype.applyItem = function(targets) {
    const item = this._selectedItem;
    const user = $gameParty.battleMembers().find(actor => {
        const rate = this._gauge.get(actor) || 0;
        return rate >= 1.0 && !this._cooldown.get(actor);
    });
﻿
    if (!user) {
        console.warn("使用者が見つかりません！");
        return;
    }
﻿
    $gameParty.loseItem(item, 1);
﻿
targets.forEach(target => {
    const action = new Game_Action(user, true);
    action.setItemObject(item); // setItem ではなく setItemObject にすると安心
    const index = target.isActor()
        ? $gameParty.members().indexOf(target)
        : $gameTroop.members().indexOf(target);
    action.setTarget(index);
    action.apply(target);
﻿
    const dmg = action.makeDamageValue(target, false);
    let multiplier = 1.0;
﻿
    // パッシブ倍率判定（使用者のスキルを参照）
    (user._skills || []).forEach(skillId => {
        const skillData = $dataSkills[skillId];
        if (!skillData) return;
﻿
        const passiveTag = skillData.meta?.Passive;
        if (passiveTag === "State:31") {
            multiplier = Math.max(multiplier, 1.5);
        }
        if (passiveTag === "State:32") {
            multiplier = Math.max(multiplier, 2.0);
        }
    });
﻿
    const finalDmg = dmg * multiplier;
    console.log(`${user.name()} のパッシブ倍率は ${multiplier} 倍　アイテム情報${item.damage.formula}最終ダメージ${finalDmg}`);
    target.gainHp(-finalDmg);
    target.startDamagePopup?.();
﻿
    if (dmg > 0) {
        this.addLog(localizedLogMessage("item_damage_message", user.name(), localizedItemName(item), target.name(), finalDmg));
    } else {if(dmg===0) this.addLog(localizedLogMessage("item_used_message", user.name(),localizedItemName(item), target.name()));
        else{
        this.addLog(localizedLogMessage("item_heal_message", user.name(),localizedItemName(item), target.name(), -finalDmg));
    }}
﻿
    // アニメ再生
    const anim = $dataAnimations[item.animationId];
    const key = `${target.isEnemy() ? "E" : "A"}:${target._gridX},${target._gridY}`;
    const cell = this._gridCellMap.get(key);
    if (anim && cell) {
        const dummy = new Sprite();
        dummy.x = cell.x + 48;
        dummy.y = cell.y + 48;
        this.addChild(dummy);
﻿
        const animation = new Sprite_Animation();
        animation.setup([dummy], anim, false, 0);
        this.addChild(animation);
﻿
        animation.onEnd = () => {
            this.removeChild(animation);
            this.removeChild(dummy);
        };
    }
﻿
    if (target.isEnemy() && target.isDead()) {
        this.addLog(localizedLogMessage("defeated_message", target.name()));
        const wrapper = this._effectWrapperMap.get(target);
        if (wrapper) {
            const fadeOut = () => {
                wrapper.opacity -= 8;
                if (wrapper.opacity > 0) requestAnimationFrame(fadeOut);
                else this.removeChild(wrapper);
            };
            fadeOut();
        }
    }
﻿
    // ▼ レジェ効果呼び出し（引数調整）
    const actor = user;
    const centerTarget = target;
    const skill = item;
    const skillMpCost = 0; // アイテムなのでMPコストなし
﻿
    window.LegendItemSystem.runLegendWeaponEffects(actor, centerTarget, skill, this)
        .then(() => wait(500))
        .then(() => window.LegendItemSystem.runLegendArmorEffects(actor, centerTarget, skill, this, skillMpCost));
});
﻿
    
﻿
    this._cooldown.set(user, true);
    this._isCommandOpen = false;
     this._gaugePaused = false;

﻿
    setTimeout(() => {
        this.resetGauge(user);
    }, 500);
﻿
    if (this._gridCellMap) {
        this._gridCellMap.forEach(cell => {
            cell._isSelectable = false;
            cell._onSelect = null;
            cell.bitmap.clear();
        });
    }
};
﻿
// 単体適用：既存の applyItemToTarget を以下のように簡略化
Scene_CustomBattle.prototype.applyItemToTarget = function(target) {
    this.applyItem([target]);
};
﻿
// 範囲適用：既存の applyAreaItemTo も以下のように簡略化
Scene_CustomBattle.prototype.applyAreaItemTo = function(center, radius) {
    const item = this._selectedItem;
    const gx0 = center._gridX;
    const gy0 = center._gridY;
﻿
    const isEnemyTarget = [1, 2, 3, 4, 5, 6].includes(item.scope);
    const isAllyTarget = [7, 8, 9, 10, 11].includes(item.scope);
﻿
    let pool = [];
    if (isEnemyTarget) {
        pool = $gameTroop.aliveMembers();
    } else if (isAllyTarget) {
        pool = $gameParty.members();
    }
﻿
    const targets = pool.filter(t => {
        const dx = Math.abs(t._gridX - gx0);
        const dy = Math.abs(t._gridY - gy0);
        return dx + dy <= radius;
    });
﻿
    this.applyItem(targets);
};
﻿
Scene_CustomBattle.prototype.onTargetCancel = function() {
    if (this._targetWindow) {
        this.removeChild(this._targetWindow);
        this._targetWindow = null;
    }
    this._skillWindow.show();
    this._skillWindow.activate();
};
﻿
Scene_CustomBattle.prototype.onTargetOk = function() {
    const target = this._targetWindow.item();
    this.removeChild(this._targetWindow);
    this._targetWindow = null;
    this.applySkillToTarget(target);
};
﻿
window.CustomSkillUtils = window.CustomSkillUtils || {};
﻿
CustomSkillUtils.applySkillDamage = async function(action, targets, skill, actor, scene, centerTarget, centerAnimation = false) {
    // 💡 防御＆配列化
    targets = (Array.isArray(targets) ? targets : [targets]).filter(t => t);
    // ⬇️ ここ！
    if (scene && targets.length > 0) {
        scene._lastTargets = [...targets];
    }
    // 🔥 ダメージ処理は今まで通り
    for (const currentTarget of targets) {
        if (!currentTarget || typeof currentTarget.traitObjects !== 'function') {
            console.warn('[WARNING] 無効なターゲットスキップ', currentTarget);
            continue;
        }
        //命中回避会心の処理
        console.log(`命中補正(hit): ${actor.hit}　対象の回避率(eva): ${currentTarget.eva}　最終命中率: ${action.itemHit() * (1 - action.itemEva(currentTarget))}`);
        console.log(`クリティカル率 (cri): ${actor.cri}　対象の会心回避率 (cev): ${currentTarget.cev}　最終クリティカル率: ${actor.cri * (1 - currentTarget.cev)}`);
        const hitRate = currentTarget._forceHit ? 1.0 : Math.min(1.0, action.itemHit() * (1 - action.itemEva(currentTarget)));
        if (Math.random() >= hitRate) {
            scene?.addLog?.(localizedLogMessage("evade_message", currentTarget.name(), actor.name(), localizedSkillName(skill)));
            continue;
        }
        
﻿
        const absorbIds = action.getAbsorbElementIds?.(currentTarget) || getAbsorbElementIds(currentTarget);
        const elements = action.getItemElements();
        const isAbsorbing = elements.some(id => absorbIds.includes(id));
        const isHpAbsorb = skill.damage?.type === 5;
        const dmg = action.makeDamageValue(currentTarget, false);
﻿
        const wasDead = currentTarget.isDead();
        // クリティカルログ（ここで確認！）
        if (action._result?.critical) {
            if (actor !== currentTarget)scene._logWindow?.addLog(getLangText("critical_occurred_message"));
            AudioManager.playSe({ name: "Thunder3", volume: 90, pitch: 100, pan: 0 });
            if (actor !== currentTarget && actor.hasPassiveSkill("跳ねる一矢")) {
                await this.performFollowupAttack(actor, currentTarget, scene);
﻿
            }
      
﻿
        }
﻿
        if (CustomSkillUtils.skillAddsAnyState(skill)) {
            const beforeHp = currentTarget.hp;
            const states = getAddedStatesFromSkill(skill);
                // 取得したすべてのステートに付与判定を実行
            (skill.effects || []).forEach(effect => {
                if (effect.code === Game_Action.EFFECT_ADD_STATE) {
                    const stateId = effect.dataId;
                    const baseRate = effect.value1 ?? 1.0;
                    applyStateWithResistCheck(actor, currentTarget, stateId, baseRate);
                }
            });
﻿
﻿
            const afterHp = currentTarget.hp;
            if (beforeHp === afterHp) {
                currentTarget.gainHp(-dmg);
            }
        } else {
            if (isAbsorbing || dmg <= 0) {
                action.apply(currentTarget);
            } else if (isHpAbsorb) {
                currentTarget.gainHp(-dmg);                  // 対象にダメージ
                actor.gainHp(Math.round(dmg));               // 使用者に吸収分回復
                currentTarget.startDamagePopup?.();
                actor.startDamagePopup?.();
                action.makeSuccess(currentTarget);
            } else {
                currentTarget.gainHp(-dmg);
                currentTarget.startDamagePopup?.();
                action.makeSuccess(currentTarget);
            }
        }
﻿
        currentTarget._lastHpDamage = dmg;

﻿
        (skill.effects || []).forEach(effect => {
            if (effect.code === Game_Action.EFFECT_REMOVE_STATE) {
                currentTarget.removeState(effect.dataId);
            }
        });
﻿
        if (!wasDead && currentTarget.isDead()) {
            if (!currentTarget.isActor()) {
                const wrapper = scene._effectWrapperMap?.get(currentTarget);
                if (wrapper) {
                    const fadeOut = () => {
                        wrapper.opacity -= 8;
                        if (wrapper.opacity > 0) requestAnimationFrame(fadeOut);
                        else scene.removeChild(wrapper);
                    };
                    fadeOut();
                }
            } else {
                const entry = scene._sprites?.find(e => e.battler === currentTarget);
                if (entry?.sprite) {
                    const bmp = entry.sprite.bitmap;
                    const fw = bmp.width / 9;
                    const fh = bmp.height / 6;
                    entry.sprite.setFrame(fw * 8, fh * 5, fw, fh);
                }
            }
        }
        const text = localizedSkillLogText(skill);
        console.log("[LogText]", skill.name, text);

        if (text) {scene._logWindow?.addLog(text);}
        else{
        if (isHpAbsorb) {
            scene._logWindow?.addLog(localizedLogMessage("drain_message", actor.name(), localizedSkillName(skill), currentTarget.name(), dmg));
        }else{

        if (dmg>0) {
            scene._logWindow?.addLog(localizedLogMessage("damage_message", actor.name(), localizedSkillName(skill), currentTarget.name(), dmg));
        } else {
            if(dmg===0){scene._logWindow?.addLog(localizedLogMessage("no_effect_message", actor.name(), localizedSkillName(skill), currentTarget.name()));
        }else{
            scene._logWindow?.addLog(localizedLogMessage("skill_heal_message", actor.name(), localizedSkillName(skill), currentTarget.name(), -dmg));
        }}}}
    }
﻿
    // 🎯 アニメーション処理（中心 or 全体）
    const anim = $dataAnimations[skill.animationId];
    if (!anim) return;
﻿
    if (centerAnimation) {
return;
﻿
    } else {
        // 今まで通り各対象に個別アニメ出すパターン
        // 各対象に順番に再生する（500ms間隔）
        for (let i = 0; i < targets.length; i++) {
            const currentTarget = targets[i];
            if (!currentTarget) continue;
﻿
            const gx = currentTarget._gridX;
            const gy = currentTarget._gridY;
﻿
            if (gx == null || gy == null) {
                console.warn(`[WARN] グリッド座標不明 → アニメスキップ`);
                continue;
            }
﻿
            const key = `${currentTarget.isEnemy?.() ? "E" : "A"}:${gx},${gy}`;
            const cell = scene._gridCellMap?.get(key);
            if (!cell) {
                console.warn(`[WARN] 該当マスが存在しない: ${key}`);
                continue;
            }
﻿
            const dummy = new Sprite();
            dummy.x = cell.x + 48;
            dummy.y = cell.y + 48;
            scene.addChild(dummy);
﻿
            await new Promise(resolve => {
                const animation = new Sprite_Animation();
                animation.setup([dummy], anim, false, 0);
                scene.addChild(animation);
﻿
                animation.onEnd = () => {
                    scene.removeChild(animation);
                    scene.removeChild(dummy);
                    resolve(); // 次のターゲットへ
                };
            });
﻿
            await wait(500); // 少し間を取ると自然に見える
        }

    }
    
    
};

function playAnimationOnGrid(scene, gx, gy, isEnemy, anim) {
    const key = `${isEnemy ? "E" : "A"}:${gx},${gy}`;
    const cell = scene._gridCellMap?.get(key);
    if (!cell || !anim) return;

    const dummy = new Sprite();
    dummy.x = cell.x + 48;
    dummy.y = cell.y + 48;
    scene.addChild(dummy);

    const animation = new Sprite_Animation();
    animation.setup([dummy], anim, false, 0);
    scene.addChild(animation);

    animation.onEnd = () => {
        scene.removeChild(animation);
        scene.removeChild(dummy);
    };
}

//時間待ち待ち
const repeatAsync = async (count, delay, callback) => {
    for (let i = 1; i < count; i++) {
        await new Promise(resolve => setTimeout(resolve, delay));
        callback(i);
    }
};
﻿
function findEnemyAt(gridX, gridY) {
    return $gameTroop.members().find(e => 
        e._gridX === gridX && 
        e._gridY === gridY &&
        e.isAlive()
    );
}
//状態異常計算
function applyStateWithResistCheck(user, target, stateId, baseRate = 1.0) {
    const resist = target.isStateResist(stateId) ? 0 : 1;
﻿
    const stateRate = target.stateRate(stateId);
﻿
    const successRate = baseRate + stateRate - resist ;
﻿
    if (Math.random() < successRate) {
        target.addState(stateId);
        target.startDamagePopup?.();
        return true;
    } else {
        console.log(`${target.name()} は状態異常 ${stateId}(${(successRate * 100).toFixed(1)}%) を耐えた`);
        return false;
    }
}
﻿
﻿
function findSpriteForBattler(battler) {
    const sprites = SceneManager._scene?._spriteset?._enemySprites || [];
    const actorSprites = SceneManager._scene?._spriteset?._actorSprites || [];
    return [...sprites, ...actorSprites].find(sprite => sprite._battler === battler);
}
CustomSkillUtils.performFollowupAttack = async function(actor, target, scene) {
    await new Promise(resolve => setTimeout(resolve, 400)); // 0.2秒待機
console.log("[DEBUG] scene.constructor.name:", scene?.constructor?.name);
console.log("[DEBUG] scene._logWindow:", scene?._logWindow);
﻿
﻿
    const followupAction = new Game_Action(actor);
    followupAction.setAttack();
    followupAction.apply(target);
﻿
    const dmg2 = followupAction.makeDamageValue(target, false);
    target.gainHp(-dmg2);
﻿
    const sprite = findSpriteForBattler(target);
    if (sprite) {
        sprite.startAnimation($dataAnimations[13], false, 0);
    }
﻿
    target.startDamagePopup?.();
    followupAction.makeSuccess(target);
};
﻿
Window_CustomSkill.prototype.initialize = function(rect, actor) {
    Window_Selectable.prototype.initialize.call(this, rect);
    this._actor = actor || null;
﻿
this._infoWindow = new Window_SkillInfo(
    new Rectangle(10, Graphics.height - 240, 300, 180)
);
﻿
    SceneManager._scene.addChild(this._infoWindow);
﻿
    if (this._actor) {
        this.refresh();
        this.select(0);
        this.activate();
    }
};
class Window_SkillInfo extends Window_Base {
    constructor(rect) {
    const width = 300;
    const height = 350;
    const x = 0;
    const y = 170;
    super(new Rectangle(x, y, width, height));
        this._skill = null;
        this.hide();
    }
﻿
    setSkill(skill) {
        if (this._skill === skill) return;
        this._skill = skill;
        this.refresh();
    }
﻿
refresh() {
    this.contents.clear();
    if (!this._skill) return;
﻿
    const w = this.contents.width;
    const lh = this.lineHeight();
﻿
    this.drawText(localizedSkillName(this._skill), 0, 0, w, "left");
    this.drawText(`MP: ${this._skill.mpCost}`, 0, lh, w, "left");
﻿
    const desc = localizedSkillDescription(this._skill);
    const lang = ConfigManager.language || "ja";
    const maxChars = (lang === "en") ? 20 : 10;
    const wrapped = this.wrapByCharCount(desc, maxChars);
    // ← 必要に応じて文字数調整

    const lines = wrapped.split("\n");
    for (let i = 0; i < Math.min(6, lines.length); i++) {
        this.drawTextEx(lines[i], 0, lh * (2 + i));
    }
}
﻿
﻿
﻿
}
﻿
Window_CustomSkill.prototype.update = function() {
    Window_Selectable.prototype.update.call(this);
﻿
    if (!this.visible || !this.active) return; // ← ✅ この行を追加
﻿
    const localX = TouchInput.x - this.x;
    const localY = TouchInput.y - this.y;
    const index = this.hitTest(localX, localY);
    const skill = this._skills?.[index];
﻿
    if (skill) {
        this._infoWindow.setSkill(skill);
        this._infoWindow.show();
    } else {
        this._infoWindow.hide();
    }
};
﻿
﻿
Window_SkillInfo.prototype.wrapByCharCount = function(text, count) {
    let result = "";
    for (let i = 0; i < text.length; i++) {
        result += text[i];
        if ((i + 1) % count === 0 && i !== text.length - 1) {
            result += "\n";
        }
    }
    return result;
};
const _Window_CustomSkill_hide = Window_CustomSkill.prototype.hide;
Window_CustomSkill.prototype.hide = function() {
    _Window_CustomSkill_hide.call(this);
    this._infoWindow?.hide(); // ← スキルウィンドウを非表示にしたら infoWindow も消す
};
﻿
const _Window_CustomSkill_deactivate = Window_CustomSkill.prototype.deactivate;
Window_CustomSkill.prototype.deactivate = function() {
    _Window_CustomSkill_deactivate.call(this);
    this._infoWindow?.hide(); // ← アクティブ解除時も infoWindow を消す（必要に応じて）
};
﻿
﻿
// 自爆スキル対応：<SelfSacrifice> を持つスキルでHP0＋大ダメージ
const _Scene_CustomBattle_applySkillToTarget = Scene_CustomBattle.prototype.applySkillToTarget;
Scene_CustomBattle.prototype.applySkillToTarget = function(centerTarget, gx, gy) {
    if (this._skillAlreadyApplied) return;
    this._skillAlreadyApplied = true;
﻿
    const actor = this._selectedActor;
    const skill = this._selectedSkill;
    const note = skill.note || "";
﻿
    actor.gainMp(-skill.mpCost);
﻿
    const isSelfSacrifice = /<SelfSacrifice>/i.test(note);
    const areaTag = parseRangeArea(note);
    const allTargets = (skill.scope >= 1 && skill.scope <= 6)
        ? $gameTroop.aliveMembers().filter(t => t)
        : $gameParty.aliveMembers().filter(t => t);
﻿
    const targets = areaTag
        ? getRangeAreaTargets(centerTarget, allTargets, areaTag)
        : [centerTarget];
﻿
    const finalTargets = Array.isArray(targets) ? targets : [targets];
﻿
    if (isSelfSacrifice) {
        for (const target of finalTargets) {
            const action = new Game_Action(actor, false);
            action.setSkill(skill.id);
            const dmg = action.makeDamageValue(target, true);
            const anim = $dataAnimations[skill.animationId];
            const isEnemy = centerTarget.isEnemy();
            playAnimationOnGrid(this, gx, gy, isEnemy, anim);
            target.gainHp(-dmg);
            target.startDamagePopup?.();

            const text = localizedSkillLogText(skill);
            if (text) $gameMessage.add(text);

        }
        this._cooldown.set(actor, true);
        this._isCommandOpen = false;
        this._gaugePaused = false;
        actor.setHp(0); // 即死
        actor.performCollapse?.();
    ﻿
        setTimeout(() => {
            this.resetGauge(actor);
        }, 500);
        
        return;
    } else {
        _Scene_CustomBattle_applySkillToTarget.call(this, centerTarget, gx, gy);
    }
};
﻿
function wait(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
}

