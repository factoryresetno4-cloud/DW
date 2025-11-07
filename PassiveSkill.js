/*:
 * @target MZ
 * @plugindesc パッシブスキルを実装：戦闘開始時効果、ガード中回復、攻撃力上昇などに対応
 * @author あなた
 *@
 * @スキルのメモ欄に以下のタグを記述：
 * @help
 * <Passive:GiveItem:爆弾>     // 戦闘開始時にアイテム名「爆弾」を1つ入手
 * <Passive:GuardRegen:10>     // ガード中にHPを毎ターン10回復
 * <Passive:State:50>             // traits による常時能力上昇（攻撃力など）
 */

(() => {

    // ▶ traits にスキルを混ぜる（攻撃力+% など）
    const _Game_Actor_traitObjects = Game_Actor.prototype.traitObjects;
    Game_Actor.prototype.traitObjects = function() {
        const base = _Game_Actor_traitObjects.call(this);
        const passiveStates = [];

        (this._skills || []).forEach(id => {
            const skill = $dataSkills[id];
            if (skill?.meta?.Passive?.startsWith("State:")) {
                const stateId = Number(skill.meta.Passive.split(":")[1]);
                const state = $dataStates[stateId];
                if (state) passiveStates.push(state);
            }
        });

        return base.concat(passiveStates);
    };

const _Scene_CustomBattle_start = Scene_CustomBattle.prototype.start;
Scene_CustomBattle.prototype.start = function() {
    _Scene_CustomBattle_start.call(this);

    $gameParty.members().forEach(actor => {
        const allSkills = actor._skills || [];
        applyStartStatesForActor(actor);
        applyContractFlagsForActor(actor);

        const hasDoubleStart = allSkills.some(id => {
            const s = $dataSkills[id];
            return s?.meta?.DoubleStartItem !== undefined;
        });

        allSkills.forEach(id => {
            const skill = $dataSkills[id];
            const giveItemName = skill?.meta?.GiveItem;
            if (!giveItemName) return;

            const item = $dataItems.find(i => i && i.name === giveItemName);
            if (!item) {
                console.warn(`[パッシブ] アイテム「${giveItemName}」が見つからない`);
                return;
            }

            const current = $gameParty.numItems(item);
            const max = $gameParty.maxItems(item);
            const amount = hasDoubleStart ? 2 : 1;
            const actual = Math.min(amount, max - current);

            if (actual > 0) {
                $gameParty.gainItem(item, actual);
                console.log(`[パッシブ] ${actor.name()} は ${item.name} を ${actual}個 入手！`);
            }
        });
    });
};



// 毎秒ガード再生処理（CustomBattle内）
const _Scene_CustomBattle_update = Scene_CustomBattle.prototype.update;
Scene_CustomBattle.prototype.update = function() {

    _Scene_CustomBattle_update.call(this);
    this.updateGuardRegen();
};

Scene_CustomBattle.prototype.updateGuardRegen = function() {
    if (!this._guardRegenTimers) this._guardRegenTimers = new Map();
    if (this._gaugePaused) return;
    const battlers = $gameParty.battleMembers().concat($gameTroop.members());

    battlers.forEach(battler => {
        const GUARD_STATE_ID = 2;
        if (!battler.isStateAffected(GUARD_STATE_ID)) {
            return;
        }
        // 防御中かつ、現在行動入力中ではない（＝コマンド待ちではない）
        if (SceneManager._scene._isCommandOpen) {
            return;
        }


        const id = battler.actorId?.() || battler.enemyId?.();
        if (id == null) return;

        const t = this._guardRegenTimers.get(id) || 0;
        const delta = 1 / 60;

        if (t >= 1.0) {
            const skillIds = battler._skills || [];
            skillIds.forEach(skillId => {
                const skill = $dataSkills[skillId];
                const amount = Number(skill?.meta?.GuardRegen);

                if (amount > 0) {
                    console.log(`[DEBUG] ${battler.name()} は ${amount} 回復予定`);
                    battler.gainHp(amount);
                    this.addLog?.(localizedLogMessage("guard_heal_message", battler.name(), amount));
                    battler.startDamagePopup?.();
                }

                        // パーセント指定（新規）
        const percent = Number(skill.meta?.GuardRegenPercent) || 0;
        if (percent > 0) {
            const regenAmount = Math.floor(battler.mhp * percent / 100);
            battler.gainHp(regenAmount);
            this.addLog?.(localizedLogMessage("guard_heal_percent_message", battler.name(), percent, regenAmount));
            battler.startDamagePopup?.();}
            });

            this._guardRegenTimers.set(id, 0);
        } else {
            this._guardRegenTimers.set(id, t + delta);
        }
    });
};
Scene_CustomBattle.prototype.updatePoisonSwamp = function() {
    if ($gameParty.isAllDead() || SceneManager._scene._battleEnded) {
    return; // 全滅済み or 戦闘終了なら毒沼処理スキップ
}
    if (this._gaugePaused) return;
    if (!this._poisonSwampTimer) this._poisonSwampTimer = 0;
    this._poisonSwampTimer += 1 / 60;
    if (this._poisonSwampTimer < 1.0) return;
    this._poisonSwampTimer = 0;

    console.log("[毒沼] 毒沼処理を実行中");

    const actors = $gameParty.battleMembers();
    const enemies = $gameTroop.members();

    actors.forEach(battler => {
        if (!battler._skills) return;

        battler._skills.forEach(id => {
            const skill = $dataSkills[id];
            const meta = skill?.meta?.Passive;
            if (!meta?.startsWith("PoisonSwamp:")) return;

            console.log(`[毒沼] ${battler.name()} に毒沼スキル検出`);


            // 敵側追加範囲（前列か中列）
            const gx = battler._gridX;
            const gy = battler._gridY;

            if (gx != null && gy != null) {
                highlightPoisonSwampArea(this, gx, gy, 2, false);

                if (gx === 0 || gx === 1) {
                    highlightPoisonSwampArea(this, 2, gy, gx === 0 ? 1 : 0, true);
                }
            }

            const radius = 2;

            if (gx == null || gy == null) {
                console.warn(`[毒沼] ${battler.name()} にグリッド座標なし`);
                return;
            }

            // 自分中心に範囲2マス（味方陣地）にいる味方に毒効果を与える
            actors.forEach(target => {
                const dx = target._gridX - gx;
                const dy = target._gridY - gy;
                const dist = Math.abs(dx) + Math.abs(dy);
                const inFriendlyZone = target._gridX <= 2;
                

            if (dist <= radius && inFriendlyZone) {
                const gauge = this._gauge?.get(target);
                if (gauge == null || gauge <= 0 || gauge >= 1.0) {
                    console.log(`[毒沼] ${target.name()} はTPB停止中、毒沼無効`);
                    return;
                }
                console.log(`[毒沼] ${target.name()} が味方範囲毒に命中（dist=${dist}）`);
                applyPoisonEffect(target, this, battler);
            }

            });

            // 正面側追加ダメージ処理
            if (gx === 0 || gx === 1) {
                const frontGx = 2;
                const frontGy = gy;

                enemies.forEach(enemy => {
                    if (enemy.isDead()) return;

                    const ex = enemy._gridX;
                    const ey = enemy._gridY;

                    if (gx === 0) {
                        // 前列：範囲1
                        const dist = Math.abs(ex - frontGx) + Math.abs(ey - frontGy);
                        if (dist <= 1) {
                            const gauge = this._gauge?.get(enemy);
                            if (gauge == null || gauge <= 0 || gauge >= 1.0) return;

                            console.log(`[毒沼] ${enemy.name()} が前列範囲毒に命中`);
                            applyPoisonEffect(enemy, this, battler); // 敵へ
                        }
                    } else if (gx === 1) {
                        // 中列：正面1体のみ
                        if (ex === frontGx && ey === frontGy) {
                            const gauge = this._gauge?.get(enemy);
                            if (gauge == null || gauge <= 0 || gauge >= 1.0) return;

                            console.log(`[毒沼] ${enemy.name()} が中列毒に命中（正面単体）`);
                            applyPoisonEffect(enemy, this, battler); // 敵へ
                        }
                    }
                });
            }

        });
    });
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


function applyPoisonEffect(target, scene, user = null) {
    if (target.isDead()) return;
    if (!user) {
        console.warn("[毒沼] ダメージ計算に使用する user が未指定");
        return;
    }

    // コマンド入力中ならスキップ
    if (SceneManager._scene?._isCommandOpen) {
        console.log(`[毒沼] ${target.name()} はコマンド入力中のため毒ダメージ無効`);
        return;
    }

    const elementId = 10;
    const base = user.atk;
    let value = Math.max(1, Math.round(base));
    const rate = target.elementRate(elementId);
    value = Math.round(value * rate);

    // 属性吸収チェック
    const absorbIds = getAbsorbElementIds(target);
    const isAbsorbing = absorbIds.includes(elementId);

    if (isAbsorbing) {
        target.gainHp(value);
        scene.addLog?.(localizedLogMessage("poison_swamp_absorb_message", target.name(), value));
        console.log(`[毒沼] ${target.name()} は属性${elementId} を吸収！`);
    } else {
        target.gainHp(-value);
        target.addState(4); // 毒ステート
        scene.addLog?.(localizedLogMessage("poison_swamp_damage_message", target.name(), value));
    }

    target.startDamagePopup?.();
        // ★ HP0で戦闘不能なら倒れる演出を出す
                if (target.isDead() && !target.isActor()) {
                   
                    const wrapper = scene._effectWrapperMap?.get?.(target);

                    if (wrapper) {
                        const fadeOut = () => {
                            wrapper.opacity -= 8;
                            if (wrapper.opacity > 0) {
                                requestAnimationFrame(fadeOut);
                            } 
                        };
                        fadeOut();
                    }
                }
}

function highlightPoisonSwampArea(scene, gx, gy, radius = 2, isEnemy = false) {
    for (let dx = -radius; dx <= radius; dx++) {
        for (let dy = -radius; dy <= radius; dy++) {
            const dist = Math.abs(dx) + Math.abs(dy);
            if (dist > radius) continue;

            const tx = gx + dx;
            const ty = gy + dy;
            const key = `${isEnemy ? "E" : "A"}:${tx},${ty}`;
            const cell = scene._gridCellMap?.get(key);
            if (!cell || cell._wasPoisonHighlighted) continue;

            cell._wasPoisonHighlighted = true;

            const panel = new Sprite(new Bitmap(96, 96));
            const bmp = panel.bitmap;

            // グラデーション背景 + 半透明
            const grd = bmp.context.createLinearGradient(0, 0, 0, 96);
            grd.addColorStop(0, "rgba(0,255,0,0.15)");
            grd.addColorStop(1, "rgba(0,180,0,0.3)");
            bmp.context.fillStyle = grd;
            bmp.context.fillRect(0, 0, 96, 96);

            // 縁取り（シャドウ風）
            bmp.context.strokeStyle = "rgba(0,100,0,0.5)";
            bmp.context.lineWidth = 2;
            bmp.context.strokeRect(1, 1, 94, 94);

            bmp._baseTexture.update();

            panel.x = cell.x;
            panel.y = cell.y;
            panel.z = 1; // 通常の cell より手前に

            scene.addChild(panel);

            // 任意：スプライトを記録して後で消せるようにする
            scene._poisonSwampPanels = scene._poisonSwampPanels || [];
            scene._poisonSwampPanels.push(panel);
        }
    }
}

// 既存 update に組み込み
const _Scene_CustomBattle_updateSwamp = Scene_CustomBattle.prototype.update;
Scene_CustomBattle.prototype.update = function() {
    _Scene_CustomBattle_updateSwamp.call(this);
    this.updatePoisonSwamp();
};

Game_BattlerBase.prototype.hasPassiveSkill = function(name) {
    return this.skills().some(skill => skill.meta.PassiveSkill === name);
};

})();

function applyContractFlagsForActor(actor, scene) {
    const skills = actor._skills || [];
    const hasContract = skills.some(id => {
        const skill = $dataSkills[id];
        return skill?.meta?.Passive === "Contract";
    });

    if (!hasContract) return;

    const cx = actor._gridX;
    const cy = actor._gridY;
    if (cx == null || cy == null) return;

    const contractStateId = 91; // ← 契約状態として与えるステートID（仮）
    const targets = $gameParty.battleMembers().filter(a => {
        if (a === actor) return false;
        const dx = Math.abs((a._gridX ?? -999) - cx);
        const dy = Math.abs((a._gridY ?? -999) - cy);
        return (dx + dy === 1); // 十字方向のみ（距離1）
    });

    targets.forEach(target => {
        target._isContracted = true;
        target._contractMasterId = actor.actorId();
        target.addState(contractStateId);
        window.addLog?.(localizedLogMessage("blood_contract_message", target.name(), actor.name()));
    });
}

const _Game_Battler_gainHp = Game_Battler.prototype.gainHp;
Game_Battler.prototype.gainHp = function(value) {
    if (value < 0 && this._isContracted) {
        const vampire = $gameActors.actor(this._contractMasterId);
        let damageAmount = Math.abs(value);

        if (vampire && vampire.isAlive()) {
            const equips = vampire.equips?.() || [];
            const hasBloodScale = equips.some(equip => equip?.meta?.LegendEffect === "BloodScale");

            // 血の天秤効果：HP支払い量を半分にする
            if (hasBloodScale) {
                console.log(`血を割り引きした`)
                damageAmount = Math.ceil(damageAmount / 2);
            }

            if (vampire.hp > damageAmount) {
                vampire.gainHp(-damageAmount);
                this.gainHp(damageAmount);
                this.startDamagePopup?.();

                const animationId = 160;
                const gridX = vampire._gridX;
                const gridY = vampire._gridY;
                const isEnemy = vampire.isEnemy?.() || false;
                const key = `${isEnemy ? "E" : "A"}:${gridX},${gridY}`;
                const cell = SceneManager._scene?._gridCellMap?.get(key);

                if (cell && $dataAnimations[animationId]) {
                    const anchorSprite = new Sprite();
                    anchorSprite.x = cell.x + 48;
                    anchorSprite.y = cell.y + 48;
                    anchorSprite.bitmap = new Bitmap(1, 1);
                    SceneManager._scene.addChild(anchorSprite);

                    const animSprite = new Sprite_Animation();
                    animSprite.setup([anchorSprite], $dataAnimations[animationId], false, 0);
                    SceneManager._scene.addChild(animSprite);

                    animSprite.onEnd = () => {
                        SceneManager._scene.removeChild(animSprite);
                        SceneManager._scene.removeChild(anchorSprite);
                    };
                }

                window.addLog?.(localizedLogMessage("blood_heal_message", this.name(), vampire.name(), damageAmount));
                return;
            } else {
                console.log(`[契約失敗] ${vampire?.name()}のHPが足りない（必要:${damageAmount}）`);
            }
        }
    }

    _Game_Battler_gainHp.call(this, value);
};



// ★ 戦闘開始時にステートを付与する処理
function applyStartStatesForActor(actor) {
    const skills = actor._skills || [];
    for (const skillId of skills) {
        const skill = $dataSkills[skillId];
        if (!skill?.meta?.Passive) continue;

        const match = skill.meta.Passive.match(/StartState\s*:\s*(\d+)/i);
        if (match) {
            const stateId = Number(match[1]);
            if ($dataStates[stateId]) {
                actor.addState(stateId);
                console.log(`[パッシブ] ${actor.name()} にステート${stateId}を戦闘開始時に付与`);
            }
        }
    }
}
//回避カウンター
const _Game_Action_apply = Game_Action.prototype.apply;
Game_Action.prototype.apply = function(target) {
    _Game_Action_apply.call(this, target);

    const result = target.result();
    const subject = this.subject(); // 攻撃者

    if (result.missed || result.evaded) {
        // 🎯 回避されたので反撃チェック
        if (target.isActor()) {
            const dodgeSkillId = getDodgeCounterSkillId(target);
            if (dodgeSkillId) {
                const counterAction = new Game_Action(target, false);
                counterAction.setSkill(dodgeSkillId);
                if (subject && !subject.isDead()) {
                    counterAction.apply(subject);
                    console.log(`[回避カウンター] ${target.name()} → ${subject.name()} にスキル${dodgeSkillId}で反撃`);
                    subject.startDamagePopup?.();
                }
            }
        }
    }
};

function getDodgeCounterSkillId(actor) {
    const skills = actor._skills || [];
    for (const id of skills) {
        const skill = $dataSkills[id];
        if (!skill?.meta?.Passive) continue;

        const match = skill.meta.Passive.match(/DodgeCounter\s*:\s*(\d+)/i);
        if (match) return Number(match[1]);
    }
    return null;
}
