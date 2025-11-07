/*:
 * @target MZ
 * @plugindesc 属性吸収機能をメモタグで実装（例: <AbsorbElement:4> で属性ID4を吸収）
 * @author あなた
 *
 * @help
 * 装備・ステートなどのメモ欄に以下のように記述することで、
 * 指定した属性を「吸収（回復）」扱いにします。
 *
 * 例：
 * <AbsorbElement:4>
 * <AbsorbElement:5>
 *
 * 対象：武器、防具、ステート、職業、敵キャラ など
 */

(() => {

    window.LegendItemSystem = window.LegendItemSystem || {};

    LegendItemSystem.weaponEffects = new Map(); // ← 武器ごとの処理を格納

    LegendItemSystem.registerWeaponEffect = function(metaTag, callback) {
        this.weaponEffects.set(metaTag, callback);
    };

    LegendItemSystem.armorEffects = new Map(); // ← Map の名前は armorEffects！

    LegendItemSystem.registerArmorEffect = function(metaTag, callback) {
        this.armorEffects.set(metaTag, callback);
    };



    LegendItemSystem.runLegendWeaponEffects = function(user, target, skill, scene) {
        const weapons = user.weapons();
        for (const w of weapons) {
            if (!w || !w.meta) continue;
            for (const tag of Object.keys(w.meta)) {
                const effectFunc = this.weaponEffects.get(tag);
                if (effectFunc) {
                    effectFunc({ user, target, skill, scene, weapon: w });
                }
            }
        }
        return Promise.resolve(); 
    };

LegendItemSystem.runLegendArmorEffects = function(user, target, skill, scene) {
    const armors = typeof target.armors === "function" ? target.armors() : target.armors || [];    
    for (const a of armors) {
        if (!a || !a.meta) continue;
        for (const tag of Object.keys(a.meta)) {
            const effectFunc = this.armorEffects.get(tag);
            if (effectFunc) {
                effectFunc({ user, target, skill, scene, armor: a });
            }
        }
    }
    return Promise.resolve(); 
};



    const _Game_Action_apply = Game_Action.prototype.apply;
    Game_Action.prototype.apply = function(target) {
        const absorbIds = getAbsorbElementIds(target);
        const elements = this.getItemElements();
        const isAbsorbing = elements.some(id => absorbIds.includes(id));

        if (isAbsorbing) {
            const dmg = this.makeDamageValue(target, false);
            target.gainHp(Math.abs(dmg)); // ダメージを正の値に変換して回復
            target.startDamagePopup?.();  // ポップアップ演出
            this.makeSuccess(target);
        } else {
            _Game_Action_apply.call(this, target);
        }
    };

    function getAbsorbElementIds(battler) {
        const traitObjects = battler.traitObjects();
        const ids = [];

        for (const obj of traitObjects) {
            const note = obj?.note || "";
            const regex = /<AbsorbElement\s*:\s*(\d+)>/gi;
            let match;
            while ((match = regex.exec(note)) !== null) {
                ids.push(Number(match[1]));
            }
        }

        return ids;
    }
//貫きの槍
LegendItemSystem.registerWeaponEffect("LegendSpear", ({ user, target, skill, scene }) => {
    if (DataManager.isItem(skill)) return;
    const allTargets = $gameTroop.aliveMembers().filter(e => e._gridX != null && e._gridY != null);
    const hitTargets = scene._lastTargets || [target]; // 攻撃時に格納されている全ターゲット（要別途対応）
    const action = new Game_Action(user, false);
    const skillId = (skill && skill.id) || 1;
    action.setSkill(skillId);
    const isColumnSkill = /<RangeArea\s*:\s*(X|[1-9]\d*)>/i.test(skill.note);
    if(isColumnSkill){
        const aliveEnemies = $gameTroop.aliveMembers().filter(e => e._gridX != null && e._gridY != null);

        // gyごとにグループ分け（縦一列処理）
        const groupsByRow = new Map();
        for (const enemy of aliveEnemies) {
            const gy = enemy._gridY;
            if (!groupsByRow.has(gy)) groupsByRow.set(gy, []);
            groupsByRow.get(gy).push(enemy);
        }

        const action = new Game_Action(user, false);
        action.setSkill(skill.id);
        const dir = -1; // ←右から左方向の貫通。逆なら +1 に

        for (const [gy, group] of groupsByRow.entries()) {
            const frontEnemy = group.reduce((prev, curr) =>
                curr._gridX > prev._gridX ? curr : prev
            );
            
            const gx = frontEnemy._gridX;

            for (let i = 1; i <= 2; i++) {
                const nx = gx + i * dir;
                const target = aliveEnemies.find(t => t._gridX === nx && t._gridY === gy && !t.isDead());
                if (target) {
                    scene.addLog?.(localizedLogMessage("pierce_hit_message", target.name()));
                    const dmg = action.makeDamageValue(target, false);
                    target.gainHp(-dmg);
                    target.startDamagePopup?.();

                    (scene._sprites || []).forEach(obj => {
                        const battler = obj.battler;
                        const sprite = obj.sprite;
                        if (battler.isEnemy() && battler.isDead()) {
                            sprite.visible = false;
                            const wrapper = scene._effectWrapperMap?.get(battler);
                            if (wrapper) wrapper.visible = false;
                        }
                    });
                }
            }
        }

    }else{

    for (const base of hitTargets) {
        const gx = base._gridX;
        const gy = base._gridY;
        const dir = -1; // ← 左から右なら+1に変える

        for (let i = 1; i <= 2; i++) {
            const nx = gx + i * dir;
            const next = allTargets.find(t => t._gridX === nx && t._gridY === gy && !t.isDead());
            if (next) {
                scene.addLog?.(localizedLogMessage("pierce_hit_message", target.name()));
                const dmg = action.makeDamageValue(next, false);
                next.gainHp(-dmg);
                next.startDamagePopup?.();

                // 倒れたら非表示に
                (scene._sprites || []).forEach(obj => {
                    const battler = obj.battler;
                    const sprite = obj.sprite;
                    if (battler.isEnemy() && battler.isDead()) {
                        sprite.visible = false;
                        const wrapper = scene._effectWrapperMap?.get(battler);
                        if (wrapper) wrapper.visible = false;
                    }
                });
            }
        }
    }}
});

// ▼ ダメージの40%を回復する盾効果
const _Game_Battler_gainHp = Game_Battler.prototype.gainHp;
Game_Battler.prototype.gainHp = function(value) {
    const isDamage = value < 0;
    if (isDamage && this.isActor()) {
        const actor = this;
        const shields = actor.armors().filter(a => a && a.meta && a.meta.HealShield !== undefined);
        if (shields.length > 0) {
            const healAmount = Math.floor(-value * 0.25);
            if (healAmount > 0) {
                setTimeout(() => {
                    if(actor.hp<isDamage)return;
                    actor.gainHp(healAmount);
                    actor.startDamagePopup?.();
                    if (SceneManager._scene?.addLog) {
                        SceneManager._scene.addLog(localizedLogMessage("shield_heal_message", actor.name(), healAmount));
                    }
                }, 0);
            }
        }
    }
    _Game_Battler_gainHp.call(this, value);
};
//三元素の杖
LegendItemSystem.registerWeaponEffect("LegendTripleElement", async ({ user, target, skill, scene }) => {
    if (!skill || skill.damage.type === 0 || [7, 8, 9, 10, 11].includes(skill.scope)) return;
    if (DataManager.isItem(skill)) return;
    const elementSkillIds = [222, 223, 224]; // 雷、水、土

    for (const id of elementSkillIds) {
        const extraSkill = $dataSkills[id];
        if (!extraSkill) continue;

        const action = new Game_Action(user, false);
        action.setSkill(id);

        const allTargets = $gameTroop.aliveMembers().filter(t => t && !t.isDead());
        const center = target || allTargets[0];

        const areaTag = parseRangeArea(extraSkill.note || "");
        const targets = areaTag
            ? getRangeAreaTargets(center, allTargets, areaTag)
            : [center];

        const animationId = extraSkill.animationId;

        if (animationId > 0) {
            for (const t of targets) {
                const gx = t._gridX;
                const gy = t._gridY;
                const key = `${t.isEnemy() ? "E" : "A"}:${gx},${gy}`;
                const cell = scene._gridCellMap?.get(key);

                if (cell) {
                    const dummy = new Sprite();
                    dummy.x = cell.x + 48;
                    dummy.y = cell.y + 48;
                    scene.addChild(dummy);

                    const animationSprite = new Sprite_Animation();
                    const animation = $dataAnimations[animationId];
                    animationSprite.setup([dummy], animation, false, 0);
                    scene.addChild(animationSprite);

                    animationSprite.onEnd = () => {
                        scene.removeChild(animationSprite);
                        scene.removeChild(dummy);
                    };
                }
            }

            await wait(500); // アニメ待機
        }



        for (const t of targets) {
            const dmg = action.makeDamageValue(t, false);
            t.gainHp(-dmg);
            t.startDamagePopup?.();
            const skillName = window.localizedSkillName?.(extraSkill) || extraSkill.name;
            const targetName = t.name?.() || "";
            scene.addLog?.(localizedLogMessage("extra_skill_hit_message", skillName, targetName));

        }

        await wait(300);
    }
});

function wait(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
}
//爆砕棍
LegendItemSystem.registerWeaponEffect("LegendBlast", async ({ user, target, skill, scene }) => {
    if (!skill || skill.damage.type === 0 || [7, 8, 9, 10, 11].includes(skill.scope)) return;
    if (!skill || skill.id === 48) return;
    if (DataManager.isItem(skill)) return;

    const blastSkillId = 48; // 爆発に使うスキル
    const blastSkill = $dataSkills[blastSkillId];
    if (!blastSkill) return;

    const action = new Game_Action(user, false);
    action.setSkill(blastSkillId);
    await wait(500);
        await CustomSkillUtils.applySkillDamage(action, target, blastSkill, user, scene);
    
});
//跳ね弓
LegendItemSystem.registerWeaponEffect("LegendBounce", async ({ user, target, skill, scene }) => {
    if (!skill || skill.damage.type === 0 || [7, 8, 9, 10, 11].includes(skill.scope)) return;
    if (DataManager.isItem(skill)) return;
    const bounceSkillId = 233; // 跳ね矢スキル
    const bounceSkill = $dataSkills[bounceSkillId];
    if (!bounceSkill) return;

    // <HitCount:X> を拾う
    const hitCountTag = skill.note.match(/<HitCount\s*:\s*(\d+)>/i);
    const hitCount = hitCountTag ? parseInt(hitCountTag[1]) : 1;

    const allEnemies = $gameTroop.aliveMembers().filter(e => e && !e.isDead());

    for (let i = 0; i < hitCount; i++) {
        const bounceTarget = allEnemies[Math.floor(Math.random() * allEnemies.length)];
        if (!bounceTarget) continue;

        const action = new Game_Action(user, false);
        action.setSkill(bounceSkillId);
        await CustomSkillUtils.applySkillDamage(action, [bounceTarget], bounceSkill, user, scene, bounceTarget);
        await new Promise(resolve => setTimeout(resolve, 400));
    }
});
//カースドブレード
LegendItemSystem.registerWeaponEffect("LegendCurse", ({ user, target, skill, scene }) => {
    if (!skill || skill.damage.type === 0 || [7, 8, 9, 10, 11].includes(skill.scope)) return;
    if (DataManager.isItem(skill)) return;
    if (target && !target.isDead()) {
        const stateId = 88;
        target.addState(stateId);
        scene.addLog?.(localizedLogMessage("curse_inflicted_message", target.name()));
        target.startDamagePopup?.();
    }
});
// どのDBオブジェクトでも使える汎用関数
function localizedDbName(obj) {
  if (!obj) return "";
  const lang = ConfigManager.language || "ja";
  const rawName = obj.name || "";

  // 先頭の色コードは維持
  const colorMatch = rawName.match(/\x1bC\[\d+\]/);
  const colorCode = colorMatch ? colorMatch[0] : "";

  // メタの翻訳名を優先
  let base = rawName.replace(/\x1bC\[\d+\]/g, ""); // 二重色コードを除去
  if (lang === "en" && obj.meta?.name_en) base = obj.meta.name_en;
  else if (lang === "zh" && obj.meta?.name_zh) base = obj.meta.name_zh;

  return colorCode + base;
}

//影の剣
LegendItemSystem.registerWeaponEffect("LegendShadow", async ({ user, target, skill, scene }) => {
    if (!skill || skill.damage.type === 0 || [7, 8, 9, 10, 11].includes(skill.scope)) return;
    if (DataManager.isItem(skill)) return;

    if (user._shadowNowProcessing) return;
    user._shadowNowProcessing = true;

    const fakeSkill = JsonEx.makeDeepCopy(skill);
    const note = fakeSkill.note || "";

    // <Repeat:X> → <Repeat:1> に強制
    const repeatMatch = note.match(/<Repeat\s*:\s*(\d+)>/i);
    if (repeatMatch) {
        fakeSkill.note = note.replace(/<Repeat\s*:\s*\d+>/i, "<Repeat:1>");
    }

    const action = new Game_Action(user, false);
    action.setSkill(fakeSkill.id);

    const areaInfo = parseRangeArea(fakeSkill.note || "");
    const potentialTargets = (fakeSkill.scope >= 1 && fakeSkill.scope <= 6)
        ? $gameTroop.aliveMembers()
        : $gameParty.aliveMembers();

    const targets = areaInfo
        ? getRangeAreaTargets(target, potentialTargets, areaInfo)
        : [target];

    scene?.addLog?.(localizedLogMessage("shadow_blade_recast_message", localizedDbName(fakeSkill)));

    // アニメーションとダメージ処理
    action._targets = targets;

  
        const gx = target._gridX;
        const gy = target._gridY;
        const isEnemy = target.isEnemy();
        const animation = $dataAnimations[fakeSkill.animationId];

        playAnimationOnGrid(scene, gx, gy, isEnemy, animation);
        await CustomSkillUtils.applySkillDamage(action, target, fakeSkill, user, scene, target, true);


    user._shadowNowProcessing = false;
});






//精霊の杖
LegendItemSystem.registerWeaponEffect("LegendManaDrain", ({ user, target, skill, scene }) => {
    if (!skill || skill.damage.type === 0 || [7, 8, 9, 10, 11].includes(skill.scope)) return;
    if (DataManager.isItem(skill)) return;

    const dmg = Math.max(0, target._lastHpDamage || 0);
    if (dmg <= 0) return;

    const mpHeal = Math.floor(dmg / 10);
    if (mpHeal > 0) {
        user.gainMp(mpHeal);
        scene?.addLog?.(localizedLogMessage("magic_absorb_mp_message", user.name(), mpHeal));
        user.startDamagePopup?.(); // MP回復表示用に（表示されるか要確認）
    }
});
//岩砕き
LegendItemSystem.registerWeaponEffect("LegendCrusher", ({ user, target, skill, scene }) => {
    if (DataManager.isItem(skill)) return;
    if (!skill || skill.damage.type === 0 || [7, 8, 9, 10, 11].includes(skill.scope)) return;

    const dmg = Math.max(0, target._lastHpDamage || 0);
    if (dmg >= 300) return;

    const add = 300 - dmg;
    target.gainHp(-add); // 足りない分だけ
    target._lastHpDamage += add; // 合計補正
    scene?.addLog?.(localizedLogMessage("rock_smasher_attack_message", 300));
    target.startDamagePopup?.();
});
//沈黙のナイフ
LegendItemSystem.registerWeaponEffect("LegendSilence", ({ user, target, skill, scene }) => {
    if (!skill || skill.damage.type === 0 || [7, 8, 9, 10, 11].includes(skill.scope)) return;
    if (!target || target.isDead()) return;
    if (DataManager.isItem(skill)) return;

    const silenceStateId = 6; // ← 沈黙ステートのID（適宜調整）
    if (!target.isStateAffected(silenceStateId)) {
        target.addState(silenceStateId);
        scene?.addLog?.(localizedLogMessage("magic_seal_message", target.name()));
        target.startDamagePopup?.();
    }
});
//反転の弓
LegendItemSystem.registerWeaponEffect("LegendReverse", async ({ user, target, skill, scene }) => {
    if (!skill || skill.damage.type === 0 || [7, 8, 9, 10, 11].includes(skill.scope)) return;
    if (!skill || skill.id === 94) return;
    if (DataManager.isItem(skill)) return;
    const group = target.isActor() ? $gameParty.aliveMembers() : $gameTroop.aliveMembers();
    const sameRowTargets = group.filter(t => t._gridY === target._gridY && t !== target && !t.isDead());

    if (sameRowTargets.length === 0) return;

    const skillId = 94; // 追加攻撃に使うスキルID（通常攻撃に近いスキルでもOK）
    const arrowSkill = $dataSkills[skillId];
    if (!arrowSkill) return;

    const action = new Game_Action(user, false);
    action.setSkill(skillId);

    scene?.addLog?.(getLangText("arrow_return_message"));
    await wait(500);
    await CustomSkillUtils.applySkillDamage(action, sameRowTargets, arrowSkill, user, scene);
});
//鏡の盾
LegendItemSystem.registerArmorEffect("LegendMirror", async ({ user, target, skill, scene }) => {
    if (!skill || skill.damage.type === 0 || !skill.hitType || !user || !target) return;
    if (!skill.damage.elementId || !skill.damage.formula) return;
    if (!target.isActor()) return;
    // 魔法スキルか判定（hitType: 1 = 魔法/必中など）
    const isMagical = skill.hitType === 2;
    if (!isMagical) return;
    const reflectChance = 1.0; // ← 必中100%、確率で調整もOK
    if (Math.random() > reflectChance) return;
    const reflectAction = new Game_Action(target, false);
    reflectAction.setSkill(skill.id); // 同じスキルを使用
    await wait(500);
    scene.addLog?.(localizedLogMessage("mirror_shield_reflect_message", target.name()));

    // ダメージ処理（スキルの範囲がある場合は元の使用者にのみ適用）
    await CustomSkillUtils.applySkillDamage(reflectAction, [user], skill, target, scene);
});
//矛盾の盾
LegendItemSystem.registerArmorEffect("ContradictShield", ({ target, skill, scene }) => {

    const lastHp = target._lastHpForShield || target.hp;
    const damageTaken = Math.max(0, lastHp - target.hp);
    target._lastHpForShield = target.hp;

    if (damageTaken > 0) {
        const bonus = Math.floor(damageTaken / 5); // 50ダメージごとに+1
        target._dynamicShieldBonus = (target._dynamicShieldBonus || 0) + bonus;

        // パラメータ再計算を促す
        target.refresh();
        scene.addLog?.(localizedLogMessage("paradox_shield_buff_message", target.name(), bonus));
    }
});

const _Game_BattlerBase_param = Game_BattlerBase.prototype.param;
Game_BattlerBase.prototype.param = function(paramId) {
    let value = _Game_BattlerBase_param.call(this, paramId);
    if (this.isActor() && (paramId === 3 || paramId === 4)) { // 3:防御, 4:魔防
        value += this._dynamicShieldBonus || 0;
    }
    return value;
};

const _Game_Battler_onBattleStart = Game_Battler.prototype.onBattleStart;
Game_Battler.prototype.onBattleStart = function() {
    _Game_Battler_onBattleStart.call(this);
    this._lastHpForShield = this.hp;
    this._dynamicShieldBonus = 0;
};
//鋼の額当て
LegendItemSystem.registerArmorEffect("IronForehead", ({ target, skill, scene }) => {
    if (!target.isActor()) return;

    const result = target.result();
    if (result.hpDamage >= target.hp) {
        if (Math.random() < 0.5) {
            const skillId = 64;
            const raiseSkill = $dataSkills[skillId];

            // 踏みとどまり処理
            result.hpDamage = target.hp; // HP1残る
            setTimeout(() => {
                if (target.isDead()) {
                    target.removeState(target.deathStateId()); // 戦闘不能ステートを解除
                    target.setHp(1); // HP1に復活

                    if (raiseSkill) {
                        const action = new Game_Action(target);
                        action.setSkill(skillId);
                        action.apply(target);
                        target.startDamagePopup?.();
                        scene.addLog?.(localizedLogMessage("iron_headband_survive_message", target.name()));
                    }
                }
            }, 10);
        }
    }
});
//血を啜る刃
LegendItemSystem.registerWeaponEffect("LegendVampire", ({ user, target, skill, scene }) => {
    if (DataManager.isItem(skill)) return;
    const action = new Game_Action(user, false);
    action.setSkill(skill.id);

    const dmg = action.makeDamageValue(target, false);
    const absorb = Math.floor(dmg * 0.5);

    if (absorb > 0 && !user.isDead()) {
        user.gainHp(absorb);
        user.startDamagePopup?.();
        scene.addLog?.(localizedLogMessage("blood_blade_absorb_message", user.name(), absorb));
    }
});
//別れ道の杖
LegendItemSystem.registerWeaponEffect("DoubleCast", async ({ user, target, skill, scene }) => {
    if (DataManager.isItem(skill)) return;
    if (user._doubleCastNowProcessing) return;

    user._doubleCastNowProcessing = true;

    const fakeSkill = JsonEx.makeDeepCopy(skill);
    const note = fakeSkill.note || "";

    // <Repeat:X> → <Repeat:1> に強制
    const repeatMatch = note.match(/<Repeat\s*:\s*(\d+)>/i);
    if (repeatMatch) {
        fakeSkill.note = note.replace(/<Repeat\s*:\s*\d+>/i, "<Repeat:1>");
    }

    const action = new Game_Action(user, false);
    action.setSkill(fakeSkill.id);

    const areaInfo = parseRangeArea(fakeSkill.note || "");
    const potentialTargets = (fakeSkill.scope >= 1 && fakeSkill.scope <= 6)
        ? $gameTroop.aliveMembers()
        : $gameParty.aliveMembers();

    const targets = areaInfo
        ? getRangeAreaTargets(target, potentialTargets, areaInfo)
        : [target];

    scene?.addLog?.(localizedLogMessage("forked_staff_repeat_message", user.name()));

    // アニメーションとダメージ処理
    action._targets = targets;

        const gx = target._gridX;
        const gy = target._gridY;
        const isEnemy = target.isEnemy();
        const animation = $dataAnimations[fakeSkill.animationId];

        playAnimationOnGrid(scene, gx, gy, isEnemy, animation);
        await CustomSkillUtils.applySkillDamage(action, target, fakeSkill, user, scene, target, true);
  

    user._doubleCastNowProcessing = false;
});

//マジックハンド
LegendItemSystem.registerWeaponEffect("MagicHand", ({ user, target, skill, scene, weapon }) => {
    if (DataManager.isSkill(skill)||!scene || !scene.applyItemToTarget) return;


        // 既にマジックハンド効果が走っていたら、再帰回数を確認
    scene._magicHandCount = scene._magicHandCount || 0;

    if (scene._magicHandCount >= 2) {
        console.log("🔁 MagicHand 効果は2回までで打ち止め");
        return;
    }
    scene._magicHandCount += 1;

    const item = scene._selectedItem;
    if (!item) return;

    const isAllyItem = [7, 8, 11].includes(item.scope); // 味方側に効果のあるアイテム
    const isEnemyItem = [1, 3].includes(item.scope);   // 敵側に効果のあるアイテム
    if (isAllyItem){
    const gx = target._gridX;
    const gy = target._gridY;
    const sameRowTargets = $gameParty.aliveMembers().filter(t => t._gridY === gy);
    for (const t of sameRowTargets) {
        if (t !== target) {
            scene.addLog?.(localizedLogMessage("item_spread_message", item.name, t.name()));

            const action = new Game_Action(user, true);
            action.setItemObject(item);
            const index = $gameParty.members().indexOf(t);
            action.setTarget(index);
            action.apply(t);
            t.startDamagePopup?.();
        }
    }
    }

  if (isEnemyItem){
    const gx = target._gridX;
    const gy = target._gridY;
    const allTargets = $gameTroop.aliveMembers().filter(t => t._gridY === gy);
    const action = new Game_Action(user);
    action.setItemObject(item);

    for (const t of allTargets) {
        if (t !== target) {
            scene.addLog?.(localizedLogMessage("item_spread_enemy_message", item.name, t.name()));
            scene.applyItem([t]);
            t.startDamagePopup?.();
        }
    }
    }
        // 再帰が終わったらカウントを戻す（ここが重要）
    if (scene._magicHandCount === 1) {
        // 一番最初の呼び出しから戻ってきた時にだけ初期化
        scene._magicHandCount = 0;
    }

});
//反応装甲
LegendItemSystem.registerArmorEffect("ReactiveArmor", ({ user, target, skill, scene, armor }) => {
    if (!user || !user.isEnemy?.()) return;
    // 火属性反撃の準備
    const damageSkillId = 159; // 火属性ダメージ用スキルID（データベースに用意）
    const fireSkill = $dataSkills[damageSkillId];

    const counterAction = new Game_Action(target, true);
    counterAction.setSkill(damageSkillId);

    CustomSkillUtils.applySkillDamage(counterAction, user, fireSkill, target, scene);

    user.startDamagePopup?.();

});
//マジックポケット
LegendItemSystem.registerArmorEffect("MagicPocket", ({ user, target, skill, scene, armor }) => {
    if (!scene || !scene._selectedItem) return;
    if (DataManager.isSkill(skill)) return;
    console.log(`マジックポケットに手を入れた１`)
    console.log(user.armors())
    // 装備している防具の中に MagicPocket があるか確認
    const hasMagicPocket = user.armors().some(armor =>
    armor && armor.meta && armor.meta.MagicPocket !== undefined
);
    if (!hasMagicPocket) return;
    const item = scene._selectedItem;
    console.log(`マジックポケットに手を入れた２`)

    // 50%でアイテムを補充（消費後に戻す）
    if (Math.random() < 0.5) {
        $gameParty.gainItem(item, 1);
        scene.addLog?.(localizedLogMessage("magic_pocket_message", user.name(), item.name));
    }
});
//星の欠片
LegendItemSystem.registerArmorEffect("LegendAutoSkill", ({ user, scene, armor }) => {
    const skillId = Number(armor.meta.LegendAutoSkill);
    if (!skillId || !scene || !user || user.isDead()) return;
    if (user.actorId?.() !== 19) return;

     if (user._hasUsedLegendAutoSkill) return;
    user._hasUsedLegendAutoSkill = true; // これを発動時にセット


    const skill = $dataSkills[skillId];
    const allEnemies = $gameTroop.aliveMembers().filter(e => e._gridX != null && e._gridY != null);

    // 対象中心をランダムに選出
    const center = allEnemies[Math.randomInt(allEnemies.length)];
    if (!center) return;

    // スキル範囲を取得
    const area = parseRangeArea(skill.note || "");
    const targets = getRangeAreaTargets(center, allEnemies, area);

const action = new Game_Action(user, false);
action.setSkill(skillId);

CustomSkillUtils.applySkillDamage(action,targets,skill,user,scene,center);

});




})();

