/*:
 * @target MZ
 * @plugindesc カスタム戦闘シーンを任意の敵グループで起動できるプラグイン
 * @author あなた
 *
 * @command startCustomBattle
 * @text カスタムバトル開始
 * @desc 指定した敵グループとカスタム戦闘を開始します。
 *
 * @arg troopId
 * @type troop
 * @text 敵グループ
 * @desc 戦闘に使用する敵グループのID
 * 
 * @arg battleback1
 * @type file
 * @dir img/battlebacks1
 * @text 背景1画像
 * @desc Battleback1 の画像名（img/battlebacks1）
 *
 * @arg battleback2
 * @type file
 * @dir img/battlebacks2
 * @text 背景2画像
 * @desc Battleback2 の画像名（img/battlebacks2）
 */


(() => {
PluginManager.registerCommand("CustomBattle", "startCustomBattle", args => {    const troopId = Number(args.troopId || 1);
    const bb1 = args.battleback1 || "";
    const bb2 = args.battleback2 || "";


    $gameTemp._customBattleTroopId = troopId;
    $gameTemp._customBattleback1 = bb1;
    $gameTemp._customBattleback2 = bb2;
    SceneManager.push(Scene_CustomBattle);
});


})();


const lastlevel = this._level;
window.GUARD_STATE_ID = 2;


const _Game_Party_battleMembers = Game_Party.prototype.battleMembers;
Game_Party.prototype.battleMembers = function () {
  const base = _Game_Party_battleMembers.call(this);
  const summons = SceneManager._scene?._summonedAllies || [];
  return base.concat(summons);
};




// ▼ TPBゲージ表示クラス（自作ゲージに書き換え）
class Sprite_TpbGauge extends Sprite {
    constructor(battler, gaugeMap) {
        super(new Bitmap(64, 6));
        this._battler = battler;
        this._gaugeMap = gaugeMap;
    }


    update() {
        super.update();
        const rate = this._gaugeMap.get(this._battler) || 0;
        this.refresh(rate);
    }


    refresh(rate) {
        const width = this.bitmap.width;
        const height = this.bitmap.height;
        this.bitmap.clear();
        this.bitmap.fillRect(0, 0, width, height, "rgba(0,0,0,0.5)");
        this.bitmap.fillRect(0, 0, width * rate, height, "lime");
    }
}


class Sprite_HpMpDisplay extends Sprite {
    constructor(battler) {
        super(new Bitmap(80, 32));
        this._battler = battler;
        this.refresh();
    }


    refresh() {
        const hpRate = this._battler.hp / this._battler.mhp;
        const mpRate = this._battler.mp / this._battler.mmp;
        this.bitmap.clear();


        // HPバー
        this.bitmap.fillRect(0, 0, 80, 8, "rgba(0,0,0,0.5)");
        this.bitmap.fillRect(0, 0, 80 * hpRate, 8, "crimson");


        // MPバー
        this.bitmap.fillRect(0, 12, 80, 8, "rgba(0,0,0,0.5)");
        this.bitmap.fillRect(0, 12, 80 * mpRate, 8, "dodgerblue");


        // HP/MP数値
        this.bitmap.textColor = "white";
        this.bitmap.drawText(`${this._battler.hp}/${this._battler.mhp}`, 0, -4, 80, 24, "center");
        this.bitmap.drawText(`${this._battler.mp}`, 0, 8, 80, 24, "center");


    }


    update() {
        super.update();
        this.refresh();
    }
}


class Sprite_State extends Sprite {
    constructor(battler) {
        super(new Bitmap(80, 20));
        this._battler = battler;
        this.anchor.set(0.5, 1);
        this._lastStateIds = [];
        this.refresh();
    }


    refresh() {
        const bmp = this.bitmap;
        bmp.clear();






        // 🌟 ステートアイコン描画
        const icons = this._battler.states()
        .filter(state => state && state.iconIndex > 0)  // ← ここも安心のnullチェック
        .map(state => state.iconIndex);
    
        icons.forEach((iconIndex, i) => {
            const pw = 32;
            const ph = 32;
            const sx = iconIndex % 16 * pw;
            const sy = Math.floor(iconIndex / 16) * ph;
            const dx = 16 + i * 20;
            const dy = 2;


            bmp.blt(ImageManager.loadSystem("IconSet"), sx, sy, pw, ph, dx, dy, 16, 16);
        });


        bmp._baseTexture.update();
    }


    update() {
        super.update();
        const current = this._battler.states().filter(s => s).map(s => s.id); // ← 🆕 null 除外
        if (!this._lastStateIds || this._lastStateIds.toString() !== current.toString()) {
            this._lastStateIds = current;
            this.refresh();
        }
    
        if (this._lastGuarding !== this._battler._isGuarding) {
            this._lastGuarding = this._battler._isGuarding;
            const _Sprite_Character_updateFrame = Sprite_Character.prototype.updateFrame;
            Sprite_Character.prototype.updateFrame = function() {
            _Sprite_Character_updateFrame.call(this);


            if (this._character instanceof Game_Actor && this._character.isGuarding()) {
                const pw = this.patternWidth();
                const ph = this.patternHeight();
                const sx = (this.characterBlockX() + this._character.pattern()) * pw;
                const sy = (this.characterBlockY() + 3) * ph; // ← 3行目固定（上から4段目）


                this.setFrame(sx, sy, pw, ph);
            }
            };


            this.refresh();
        }
    }
    
}


function getAddedStatesFromSkill(skill) {
    return skill.effects
        .filter(effect => effect.code === Game_Action.EFFECT_ADD_STATE)
        .map(effect => effect.dataId);
}


// 🆕 クリティカル判定を追加：攻撃時に使用
Game_Action.prototype.makeDamageValue = function(target, criticalOverride = false) {
    const item = this.item();
    let baseValue = this.evalDamageFormula(target);


    // 属性有効度（←これが抜けていた）
    baseValue *= this.calcElementRate(target);


    // 防御力無視チェック
    const pdr = (typeof target._forcePdr !== 'undefined') ? target._forcePdr : target.pdr;
    const mdr = target.mdr;


    if (this.isPhysical()) {
        baseValue *= pdr;
    } else if (this.isMagical()) {
        baseValue *= mdr;
    }


    const critical = criticalOverride || (Math.random() < this.subject().cri * (1 - target.cev));
    const value = critical ? baseValue * 1.5 : baseValue;
    return Math.round(value);
};






// ▼ カスタム戦闘シーン本体
class Scene_CustomBattle extends Scene_Base {
    constructor() {
        super();
        this._sprites = [];
        this._gauge = new Map();
        this._cooldown = new Map();
        this._timerCount = 0;
        this._logLines = [];
        this._battleEnded = false;
        this._isCommandOpen = false;
        this._totalExp = 0; 
        this._totalGold = 0;
    }


    create() {
        super.create();
        this._effectWrapperMap = new Map(); // ← 必ずここで初期化！
    
        this.setupLogWindow();
        this.createBackground();
        this.createGrid();
        this.startBattle();
        this.createStatus();
        this.createEnemies();
        


        this._hoverInfoSprite = new Sprite(new Bitmap(160, 100));
        this._hoverInfoSprite.x = Graphics.width / 2 - 80;
        this._hoverInfoSprite.y = 20;
        this.addChild(this._hoverInfoSprite);
        this.createUi();
        this.createCommandButtons();
        this._gaugePaused = false;
        this.showContractPulse();




    }
    
    setupLogWindow() {
        const rect = new Rectangle(0, Graphics.height - 120, Graphics.width, 120);
        this._logWindow = new Window_ScrollableLog(rect);
        this.addChild(this._logWindow);
    }




    createBackground() {
        const bb1Name = $gameTemp._customBattleback1 || "Grassland";
        const bb2Name = $gameTemp._customBattleback2 || "Smoke";


        this._background1 = new Sprite(ImageManager.loadBattleback1(bb1Name));
        this._background2 = new Sprite(ImageManager.loadBattleback2(bb2Name));


        this.addChildAt(this._background1, 0);
        this.addChildAt(this._background2, 1);
    }








    createGrid() {
        // 線描画レイヤー（既存）
        const grid = new Sprite(new Bitmap(Graphics.width, Graphics.height));
        const ctx = grid.bitmap.context;
        grid.bitmap.paintOpacity = 64;
        ctx.strokeStyle = "white";
        ctx.lineWidth = 2;
        ctx.beginPath();
    
        // 敵側グリッド（左）
        for (let i = 0; i <= 3; i++) {
            ctx.moveTo(48 + i * 96, 96);
            ctx.lineTo(48 + i * 96, 384);
            ctx.moveTo(48, 96 + i * 96);
            ctx.lineTo(336, 96 + i * 96);
        }
        ctx.strokeRect(48, 96, 288, 288);
    
        // 味方側グリッド（右）
        for (let i = 0; i <= 3; i++) {
            ctx.moveTo(480 + i * 96, 96);
            ctx.lineTo(480 + i * 96, 384);
            ctx.moveTo(480, 96 + i * 96);
            ctx.lineTo(768, 96 + i * 96);
        }
        ctx.strokeRect(480, 96, 288, 288);
    
        ctx.stroke();
        this.addChild(grid); // 背景グリッドとして表示
    
        // ------------------------
        // ✅ ハイライト＆クリック可能なマス生成
        // ------------------------
    
        this._gridCellMap = new Map();
    
        const createCell = (gx, gy, offsetX, offsetY, isEnemySide) => {
            const cell = new Sprite(new Bitmap(96, 96));
            cell.x = offsetX + gx * 96;
            cell.y = offsetY + gy * 96;
            cell._gridX = gx;
            cell._gridY = gy;
            cell._isSelectable = false;
            cell._onSelect = null;
    
            // タッチ判定処理
            cell.update = function () {
                Sprite.prototype.update.call(this);
                const bmp = this.bitmap;
                bmp.clear(); // まず全部消す
                if (this._wasPoisonHighlighted) {
                    bmp.fillRect(0, 0, 96, 96, "rgba(0,255,0,0.3)");
                }
                if (this._isSelectable) {
                    bmp.fillRect(0, 0, 96, 96, "rgba(255,255,0,0.3)");
                }




                // 🆕 マウスが乗ってるかを判定
            const scene = SceneManager._scene;
            const hover = TouchInput.x >= this.x && TouchInput.x < this.x + 96 &&
                        TouchInput.y >= this.y && TouchInput.y < this.y + 96;


        if (hover) {
        
                const enemy = $gameTroop.members().find(t => t._gridX === gx && t._gridY === gy && t.isAlive());


            if (enemy&&this.x < 400) {
                const bmp = scene._hoverInfoSprite.bitmap;
                bmp.clear();


                bmp.textColor = "white";
                bmp.fontSize = 20;
                bmp.drawText(enemy.name(), 0, 0, 160, 24, "center");


                // HPゲージ
                const hpRate = enemy.hp / enemy.mhp;
                bmp.fillRect(30, 28, 100, 8, "rgba(0,0,0,0.5)");
                bmp.fillRect(30, 28, 100 * hpRate, 8, "crimson");
                // HP数値表示
                bmp.fontSize = 16;
                bmp.textColor = "white";
                bmp.drawText(`${enemy.hp}/${enemy.mhp}`, 45, 33, 160, 24);




                // TPBゲージ
                const gaugeRate = scene._gauge.get(enemy) || 0;
                bmp.fillRect(40, 55, 80, 6, "rgba(0,0,0,0.5)");
                bmp.fillRect(40, 55, 80 * gaugeRate, 6, "lime");
                // WeakInfo メモタグを表示（追加行）
                const weakInfo = enemy.enemy().meta.WeakInfo;
                if (weakInfo) {
                    bmp.fontSize = 16;
                    bmp.textColor = "aqua";
                    bmp.drawText(weakInfo, 0, 72, 160, 24, "center");
                }


            }
                } else {
                //    scene._hoverInfoSprite.bitmap.clear();
                }






                    
                        if (this._isSelectable) {
                            // 黄色い半透明塗りつぶし
                            bmp.fillRect(0, 0, 96, 96, "rgba(255, 255, 0, 0.2)");
                        }
                    
                        if (TouchInput.isTriggered()) {
                            const x = TouchInput.x;
                            const y = TouchInput.y;
                            if (x >= this.x && x < this.x + 96 && y >= this.y && y < this.y + 96) {
                                if (this._onSelect) this._onSelect();
                            }
                        }
            };
            
            
    
            this.addChild(cell);
            const key = `${isEnemySide ? "E" : "A"}:${gx},${gy}`;
            this._gridCellMap.set(key, cell);
        };
    
        // 敵側マス
        for (let gx = 0; gx < 3; gx++) {
            for (let gy = 0; gy < 3; gy++) {
                createCell.call(this, gx, gy, 48, 96, true);
            }
        }
    
        // 味方側マス
        for (let gx = 0; gx < 3; gx++) {
            for (let gy = 0; gy < 3; gy++) {
                createCell.call(this, gx, gy, 480, 96, false);
            }
        }
    }
    
   createStatus() {
    const actors = $gameParty.battleMembers();
    const cellSize = 96;
    const gridOffsetX = 480;
    const gridOffsetY = 96;


    actors.forEach(actor => {
        const bmp = ImageManager.loadSvActor(actor.battlerName());
        bmp.addLoadListener(() => {
            const spr = new Sprite(bmp);
            const fw = bmp.width / 9;
            const fh = bmp.height / 6;
            spr.setFrame(0, 0, fw, fh);
            spr.anchor.set(0.5, 0.5);
    
            let wasDead = actor.isDead();
            spr.update = function () {
                Sprite.prototype.update.call(this);
                const isDead = actor.isDead();
                const isGuarding = actor._isGuarding;


                if (wasDead && !isDead) {
                    this.setFrame(0, 0, fw, fh);
                    console.log(`[DEBUG] ${actor.name()} が蘇生したのら`);
                } else if (!wasDead && isDead) {
                    this.setFrame(fw * 8, fh * 5, fw, fh); // 倒れポーズ
                    console.log(`[DEBUG] ${actor.name()} が倒れたのら`);
                } else if (isDead) {
                    // ← ここを追加！死んでたら優先して倒れたままにする
                    this.setFrame(fw * 8, fh * 5, fw, fh);
                } else if (isGuarding) {
                    this.setFrame(fw * 0, fh * 3, fw, fh);
                    console.log(`[DEBUG] ${actor.name()} がガードした`);
                } else {
                    this.setFrame(fw * 0, fh * 0, fw, fh);
                }


                wasDead = isDead;
            };


            


            const gx = actor._gridX ?? 3;
            const gy = actor._gridY ?? 0;
            const sprX = gridOffsetX + gx * cellSize + cellSize / 2;
            const sprY = gridOffsetY + gy * cellSize + cellSize / 2;
            spr.x = sprX;
            spr.y = sprY;


            const wrapper = new Sprite();
            wrapper.addChild(spr);


            // 🆕 ステートオーバーレイをラッパーに追加
            const stateIcon = new Sprite_State(actor);
            stateIcon.x = spr.x;
            stateIcon.y = spr.y - 20; 
            wrapper.addChild(stateIcon);
            
            
            this.addChild(wrapper);


            this._sprites.push({ battler: actor, sprite: spr });
            this._effectWrapperMap.set(actor, wrapper);


            const hpmp = new Sprite_HpMpDisplay(actor);
            hpmp.x = sprX - 40;
            hpmp.y = sprY + 4;
            this.addChild(hpmp);


            const tpb = new Sprite_TpbGauge(actor, this._gauge);
            tpb.x = sprX - 32;
            tpb.y = sprY + 36;
            this.addChild(tpb);
        });
    });


}


 


    createUi() {
        this._timerSprite = new Sprite(new Bitmap(200, 40));
        this._timerSprite.x = 20;
        this._timerSprite.y = 20;
        this.addChild(this._timerSprite);
    }


    createCommandButtons() {
        const labels = ["Attack", "Skill", "Item", "Guard"];
        const sx = Graphics.width - 130;
        const sy = Graphics.height - 230;
    
        // 🆕 アクター名ラベルの追加
        this._actorNameLabel = new Sprite(new Bitmap(120, 32));
        this._actorNameLabel.x = sx - 120; // 攻撃ボタンの左側
        this._actorNameLabel.y = sy;
        this.addChild(this._actorNameLabel);
    
        this._commandButtons = labels.map((label, i) => {
            const btn = new Sprite(new Bitmap(100, 32));
            btn.bitmap.fillRect(0, 0, 100, 32, "rgba(0,0,0,0.6)");
            btn.bitmap.textColor = "white";
            btn.bitmap.fontSize = 20;
            btn.bitmap.drawText(label, 0, 0, 100, 32, "center");
            btn.x = sx;
            btn.y = sy + i * 36;
            btn._wasDown = false;
            btn.setHandler = function(handler) { this._handler = handler; };
            btn.update = function() {
            const was = this._wasDown;
            const now = TouchInput.isPressed();


            const scene = SceneManager._scene;
            if (scene._skillWindow?.visible || scene._itemWindow?.visible) {
                this._wasDown = now;
                return;
            }


            if (!was && now) {
                const tx = TouchInput.x;
                const ty = TouchInput.y;
                if (tx >= this.x && tx < this.x + 100 && ty >= this.y && ty < this.y + 32) {
                    this._handler();
                }
            }
            this._wasDown = now;
        };




            btn.setHandler(() => this.onCommandSelected(label));
            this.addChild(btn);
            return btn;
        });
        const fleeBtn = new Sprite(new Bitmap(100, 32));
        fleeBtn.bitmap.fillRect(0, 0, 100, 32, "rgba(0,0,0,0.6)");
        fleeBtn.bitmap.textColor = "white";
        fleeBtn.bitmap.fontSize = 20;
        fleeBtn.bitmap.drawText("Escape", 0, 0, 100, 32, "center");
        fleeBtn.x = Graphics.width - 110;
        fleeBtn.y = 20;
        fleeBtn._wasDown = false;


fleeBtn.update = function() {
    const was = this._wasDown;
    const now = TouchInput.isPressed();
    if (!was && now) {
        const tx = TouchInput.x;
        const ty = TouchInput.y;
        if (tx >= this.x && tx < this.x + 100 && ty >= this.y && ty < this.y + 32) {
                if (!SceneManager._scene._isCommandOpen) {
                    SoundManager.playBuzzer();
                    return;
                }
            SoundManager.playCancel();
            AudioManager.playBgm($dataMap.bgm); // マップBGMに戻す
            SceneManager.pop(); // マップに戻る
        }
    }
    this._wasDown = now;
};






this.addChild(fleeBtn);
this._commandButtons.push(fleeBtn);


    }


    update() {
        super.update();
        if (!this._battleEnded) this.updateBattle();
        this._commandButtons.forEach(btn => btn.update());
    
        // 🆕 グリッドセルも毎フレーム更新！
        this._gridCellMap.forEach(cell => cell.update?.());

            const readies = $gameParty.battleMembers().filter(a => {
        const g = this._gauge.get(a) || 0;
        return g >= 1 && !this._cooldown.get(a);
        });

        const ready = readies[0];
        if (ready && this._selectedActor !== ready) {
            this._selectedActor = ready;
            this.updateActorNameLabel(); // ターン開始時に名前更新
        }
    }
    
updateBattle() {
    if (this.isInputLocked()) return;


    this.updateBattleGauge();
    this.updateStates();
    this.updateTimer();

}


isInputLocked() {
    return (
        this._isCommandOpen ||
        this._skillWindow?.visible ||
        this._itemWindow?.visible ||
        this._skillWindow?.active ||
        this._itemWindow?.active ||
        this._messageWindow?.isOpen?.()  // メッセージも念のため
    );
}






    updateTimer() {
        if (this._gaugePaused) return; // ← ゲージ停止中はタイマーも止める


        this._timerCount++;
        const sec = (this._timerCount / 60).toFixed(1);
        this._timerSprite.bitmap.clear();
        this._timerSprite.bitmap.drawText(`Time: ${sec}`, 0, 0, 200, 40, "left");
    }




    updateBattleGauge() {
        if (this._gaugePaused) return; // ← 一時停止中なら進まない
        $gameParty.battleMembers().concat($gameTroop.members()).forEach(battler => {
            if (!battler || battler.isDead() || this._cooldown.get(battler)) return;
            let val = (this._gauge.get(battler) || 0) +(Math.sqrt(battler.agi) + 1) / 1000;
            // TPBゲージが満タンになった瞬間にターン処理
            if (val >= 1) {
                val = 1;




                // 🆕 ステートのターン経過処理（自動解除あり）
                if (battler.isAlive()) {
                    battler.onTurnEnd?.(); // 念のため標準関数呼び出し（ログやリジェネ対応など）


                    battler.states().forEach(state => {
                        if (state.autoRemovalTiming === 1) { // ターン終了時解除対象
                            battler.updateStateTurns(state);
                        }
                    });


                    battler.removeStatesAuto(1); // 1ターン経過ぶん解除処理
                }
                // 💤 行動不能チェック
                if (battler.isRestricted()) {
                    this._cooldown.set(battler, true);
                    setTimeout(() => this.resetGauge(battler), 500);
                    return;
                }




                if (battler.isStateAffected(GUARD_STATE_ID)) {
                    battler.removeState(GUARD_STATE_ID);
                    battler._isGuarding = false; // ガード解除
                }


                if (battler.isActor()) {
                    this._isCommandOpen = true;
                    this._gaugePaused = true; 
                    battler._hasUsedLegendAutoSkill = false; 



                } else {
                    battler.makeActions();
                    this._cooldown.set(battler, true);
                    this.performAction(battler);
                    setTimeout(() => this.resetGauge(battler), 500);
                }
            }


            this._gauge.set(battler, val);
        });
    }
    


    updateStates() {
        if (!this._stateTick) this._stateTick = 0;
        this._stateTick++;
    
        // 60フレームに1回（≒1秒に1回）実行
        if (this._stateTick % 60 !== 0) return;
    
        const allBattlers = $gameParty.battleMembers().concat($gameTroop.members());
    
        allBattlers.forEach(battler => {
            if (battler.isDead()) return;
    
          
        });
    }
    


onCommandSelected(command) {

    const readies = $gameParty.battleMembers().filter(a => {
        const g = this._gauge.get(a) || 0;
        return g >= 1 && !this._cooldown.get(a);
    });

    const ready = readies[0]; // ← battleMembers()の左から順に優先
    this._selectedActor = ready;

    // 名前ラベル更新
    this.updateActorNameLabel();


    if (!ready) return;

    const actor = ready; // ターン中のアクターが渡ってきている前提
    if (!actor || !actor.armors) return;

    actor.armors().forEach(armor => {
        if (armor?.meta?.LegendAutoSkill) {
            const skillId = Number(armor.meta.LegendAutoSkill);
            const skill = $dataSkills[skillId];
            if (!skill) return;

            LegendItemSystem.armorEffects.get("LegendAutoSkill")?.({
                user: actor,
                scene: this,
                armor
            });
        }
    });


    if (!ready.isAlive()) {
        this.addLog(localizedLogMessage("fainted_message", ready.name()));
        this._cooldown.set(ready, true);
        setTimeout(() => {
            this.resetGauge(ready);
            this._isCommandOpen = false;
            this._gaugePaused = false;
        }, 500);
        return;
    }

    if (ready.isRestricted()) {
    this.addLog(localizedLogMessage("unable_to_act", ready.name()));
    this._cooldown.set(ready, true);
    setTimeout(() => {
        this.resetGauge(ready);
        this._isCommandOpen = false;
        this._gaugePaused = false;
    }, 500);
    return;
    }


    this._isCommandOpen = false;
    SceneManager._scene.updateDeadEnemyCleanup();

    switch (command) {
        case "Attack":
            this.startTargetSelection(ready);
            break;

        case "Skill":
            this.openSkillWindow(ready);
            break;

        case "Item":
            this.openItemWindow(ready);
            break;

        case "Guard":
            this.addLog(localizedLogMessage("guard_message", ready.name()));
            const guardStateId = 2;
            ready.addState(guardStateId);
            this._cooldown.set(ready, true);
            setTimeout(() => {
                this.resetGauge(ready);
                this._isCommandOpen = false;
                this._gaugePaused = false;
            }, 500);
            break;
    }
}



    onSkillCancel() {
        SoundManager.playCancel();
        this._skillWindow.hide();
        this._isCommandOpen = false;
    }


async performAction(battler, explicitTarget = null, forceSkill = null) {
        
         const attacker = battler; 
        let target = null;
        
        let skill = forceSkill;
        if (!skill) {
            const skillId = battler.attackSkillId?.() || 1;
            skill = $dataSkills[skillId];
        }
        if (!skill) return;
        // あとは既存の処理でOK！
    
    (function() {
    const _Game_Enemy_makeActions = Game_Enemy.prototype.makeActions;
    Game_Enemy.prototype.makeActions = function() {
        _Game_Enemy_makeActions.call(this);
        if ($gameParty.isAllDead()) {
            console.warn("味方全滅してるのでスキル処理スキップ");
            return;
        }



        const actions = this.enemy().actions;
        //console.log(`\n[DEBUG] ${this.name()} の行動候補:`);


        actions.forEach((action, index) => {
            const skill = $dataSkills[action.skillId];
            const rating = action.rating;
            const conditionType = action.conditionType;
            const value1 = action.conditionParam1;
            const value2 = action.conditionParam2;
            const canUse = this.meetsCondition(action) && this.canUse(skill);


            //console.log(`候補${index + 1}: ${skill.name}`);
            //console.log(`  - 優先度(R): ${rating}`);
            //console.log(`  - 条件タイプ: ${conditionType}, Param1: ${value1}, Param2: ${value2}`);
            //console.log(`  - 使用可能？: ${canUse}`);
        });


        const selected = this._actions.map(a => a.item()).map(i => i?.name).filter(Boolean);
        //console.log(`[DEBUG] 最終的に選ばれた行動: ${selected.join(', ') || '(なし)'}`);
    };
})();
(function() {
    const _Game_Enemy_canUse = Game_Enemy.prototype.canUse;
    Game_Enemy.prototype.canUse = function(item) {
        const original = _Game_Enemy_canUse.call(this, item);
        if (!original) return false;


        // 召喚スキルの場合は空きマスがないと不可
        const note = item?.note || "";
        const summonEnemyMatch = note.match(/<SummonEnemy\s*:\s*(\d+)>/i);
        if (summonEnemyMatch) {
            const cell = SummonUtils.findEmptyEnemyFrontCell?.();
            if (!cell) return false;
        }


        return true;
    };
})();


    //敵の行動について
        if (battler.isEnemy()) {
            await new Promise(resolve => setTimeout(resolve, 1000));

            const action = battler.currentAction();
            if (!action || !action.isValid()) return;


            const skill = action.item();
            if (!skill || !skill.damage) return;
        
           
            const animId = skill.animationId; // ★ 追加！
            const anim = $dataAnimations[animId];
            
            const targets = action.makeTargets(); // まずターゲット取得




            // --- 敵召喚処理 ---
            const summonEnemyMatch = (skill.note || "").match(/<SummonEnemy\s*:\s*(\d+)>/i);
            if (summonEnemyMatch) {
                const enemyId = Number(summonEnemyMatch[1]);
                const cell = SummonUtils.findEmptyEnemyFrontCell?.();
                if (cell) {
                    const summoned = new Game_Enemy(enemyId, cell.gx, cell.gy);
                    summoned._gridX = cell.gx;
                    summoned._gridY = cell.gy;


                    // 敵リストに追加
                    $gameTroop._enemies.push(summoned);


                    // ★ ここをawaitで待つ
                    await SceneManager._scene.createSingleEnemyAsync(summoned);


                    // 並び替えて描画順調整
                    const enemies = $gameTroop.members().slice();
                    enemies.sort((b, a) => (b._gridZ ?? 0) - (a._gridZ ?? 0));


                    for (const enemy of enemies) {
                        const wrapper = SceneManager._scene._effectWrapperMap.get(enemy);
                        if (wrapper && wrapper.parent) {
                            SceneManager._scene.removeChild(wrapper);
                            SceneManager._scene.addChild(wrapper);
                        }
                    }
                }
            }




            // スキルのタグをパースする
            let rangeType = skill.note.match(/<Range:melee>/i);
            if(skill.note.match(/<Range:melee>/i))
                rangeType = "melee";
         
            const areaTypeMatch = skill.note.match(/<RangeArea\s*:\s*([^\s>]+)>/i);
            const areaType = areaTypeMatch?.[1]?.toUpperCase() || null;


            console.log(`[DEBUG] skill: ${skill.name}, rangeType: ${rangeType}, areaType: ${areaType}`);




            let filteredTargets = targets;


            if (rangeType === "melee") {
                const aliveWithGrid = $gameParty.battleMembers().filter(t => t._gridX != null && t.isAlive());
                if (aliveWithGrid.length > 0) {
                    const minX = Math.min(...aliveWithGrid.map(t => t._gridX));
                    const frontRow = aliveWithGrid.filter(t => t._gridX === minX);
                    const randomTarget = frontRow[Math.floor(Math.random() * frontRow.length)];
                    filteredTargets = [randomTarget];
                }
            }




            // ▼▼▼ AreaType による列範囲制限（前述の rangeType に上書き）
            if (areaType === "X" && filteredTargets.length > 0) {
                const gx = filteredTargets[0]._gridX;
                filteredTargets = $gameParty.battleMembers().filter(t => t._gridX === gx && t.isAlive());
            }
            if (areaType === "Y" && filteredTargets.length > 0) {
                const gy = filteredTargets[0]._gridY;
                filteredTargets = $gameParty.battleMembers().filter(t => t._gridY === gy && t.isAlive());
            }
                        if (/^\d+$/.test(areaType) && filteredTargets.length > 0) {
                const center = filteredTargets[0]; // 中心ターゲット
                const range = Number(areaType);


                filteredTargets = $gameParty.battleMembers().filter(t => {
                    if (!t.isAlive() || t._gridX == null || t._gridY == null) return false;
                    const dx = Math.abs(t._gridX - center._gridX);
                    const dy = Math.abs(t._gridY - center._gridY);
                    return dx + dy <= range;
                });
            }




            console.log("[DEBUG] filteredTargets:", filteredTargets.map(t => ({
                name: t.name(),
                hp: t.hp,
                gridX: t._gridX,
                gridY: t._gridY
            })));


            if (filteredTargets.length > 0) {
                target = filteredTargets[Math.floor(Math.random() * filteredTargets.length)];
            } else {
                console.warn("[WARN] 有効なターゲットが見つかりません");
                return;
            }
            const subject = action.subject();


            for (const t of filteredTargets) {
                const skill = action.item();


                const eva = 0.05
                const hitRate = Math.min((1 - eva));


                // 命中判定
                console.log(`命中補正(hit): ${subject.hit}　対象の回避率(eva): ${t.eva}　最終命中率: ${action.itemHit() * (1 - t.eva)}`);
                console.log(`クリティカル率 (cri): ${subject.cri}　対象の会心回避率 (cev): ${t.cev}　最終クリティカル率: ${subject.cri * (1 - t.cev)}`);


                if (Math.random() >= hitRate) {
                this.addLog?.(localizedLogMessage("evade_message", t.name(), subject.name(), window.localizedSkillName(skill)));
                    continue;
                }


                const dmg = action.makeDamageValue(t, false);
                
                // クリティカル演出ログ＆SE
                if (action._result?.critical) {
                    this?.addLog?.(localizedLogMessage("critical_message", subject.name(), window.localizedSkillName(skill)));
                    AudioManager.playSe({ name: "Thunder3", volume: 90, pitch: 110, pan: 0 });
                }


                const absorbIds = getAbsorbElementIds(t);
                const elements = action.getItemElements();
                const isAbsorbing = elements.some(id => absorbIds.includes(id));


                if (CustomSkillUtils.skillAddsAnyState(skill)) {
                    const beforeHp = t.hp;
                    action.apply(t);
                    const afterHp = t.hp;
                    if (beforeHp == afterHp) {
                        t.gainHp(-dmg);
                    }
                } else {
                    if (isAbsorbing || dmg <= 0) {
                        action.apply(t);
                    } else {
                        const dmg = action.makeDamageValue(t, false);
                        t.gainHp(-dmg);

                        action.makeSuccess(t);
                    }
                }
                



                skill.effects.forEach(effect => {
                    if (effect.code === Game_Action.EFFECT_REMOVE_STATE) {
                        t.removeState(effect.dataId);
                    }
                });




                if (dmg > 0) {
                    const scene = SceneManager._scene; 
                    const text = localizedSkillLogText(skill);
                    if (text) {scene._logWindow?.addLog(text);}else{
                        this.addLog(localizedLogMessage("battle_log_damage", battler.name(), localizedSkillName(skill), t.name(), dmg));}
                    } else if (dmg < 0) {
                        this.addLog(localizedLogMessage("heal_message", t.name(), -dmg));
                    } else {
                        if (battler !== t) {
                            this.addLog(localizedLogMessage("no_damage_message", battler.name(), t.name()));
                        } else {
                            this.addLog(localizedLogMessage("used_skill_message", t.name(), window.localizedSkillName(skill)));

                        }
                    }
            const scene = SceneManager._scene;
            window.LegendItemSystem.runLegendArmorEffects(subject, target, skill, scene);
                if (t.isDead() && !t.isActor()) {
                    this.addLog(localizedLogMessage("defeated_message", t.name()));
                    const wrapper = this._effectWrapperMap.get(t);
                    if (wrapper) {
                        const fadeOut = () => {
                            wrapper.opacity -= 8;
                            if (wrapper.opacity > 0) {
                                requestAnimationFrame(fadeOut);
                            } else {
                                this.removeChild(wrapper);
                            }
                        };
                        fadeOut();
                    }
                }
                
            }


            
            if (!target) {
                console.warn("[WARN] performAction にターゲットが見つかりませんでした！");
                return;
            }
            
            const gx = target._gridX;
            const gy = target._gridY;
            const key = `${target.isEnemy() ? "E" : "A"}:${gx},${gy}`;
            const cell = this._gridCellMap.get(key);


            if (anim && cell) {
                const dummy = new Sprite();
                dummy.x = cell.x + 48;
                dummy.y = cell.y + 48;
                this.addChild(dummy);


                const animation = new Sprite_Animation();
                animation.setup([dummy], anim, false, 0);
                this.addChild(animation);


                animation.onEnd = () => {
                    this.removeChild(animation);
                    this.removeChild(dummy);
                };


                console.log(`[DEBUG] 敵のアニメ再生位置: (${dummy.x}, ${dummy.y})`);
            } else {
                console.warn("[WARN] アニメまたはグリッドセルが見つかりません", anim, cell);
            }


            // ▼ 反撃処理：反撃率があれば通常攻撃で即反撃
            // 🛡 ステートID 22.92 を反撃状態とする
            const COUNTER_STATE_IDS = [22, 92];


            Game_Battler.prototype.itemCounterChance = function(item) {
                // いずれかのステートがあるかチェック
                const hasCounterState = COUNTER_STATE_IDS.some(id => this.isStateAffected(id));
                if (!hasCounterState) return 0;


                // ステートがある場合だけ反撃率を返す（例: traitsの積）
                return this.traitsPi(Game_BattlerBase.TRAIT_COUNTER);
            };


            const counterRate = target.itemCounterChance(skill);
            const isAttackSkill = [1, 2].includes(skill.damage.type); 
            if(!isAttackSkill)return;


            if (Math.random() < counterRate) {




                setTimeout(() => {


                const counter = new Game_Action(target, true);
                counter.setAttack();
                counter.apply(attacker);
                const animId = $dataSkills[counter.item().id]?.animationId;
                    const gx = attacker._gridX;
                    const gy = attacker._gridY;
                    const key = `${attacker.isEnemy() ? "E" : "A"}:${gx},${gy}`;
                    const cell = this._gridCellMap.get(key);


                    if (animId && cell) {
                        const dummy = new Sprite();
                        dummy.x = cell.x + 48;
                        dummy.y = cell.y + 48;
                        this.addChild(dummy);


                        const animation = new Sprite_Animation();
                        animation.setup([dummy], $dataAnimations[animId], false, 0);
                        this.addChild(animation);


                        animation.onEnd = () => {
                            this.removeChild(animation);
                            this.removeChild(dummy);
                        };
                    }




                const counterDmg = counter.makeDamageValue(attacker, false);
                attacker.gainHp(-counterDmg);




                this.addLog(localizedLogMessage("counter_message", target.name(), attacker.name(), counterDmg));
            }, 400);
            }
            //自爆技
            const enemySacrifice = (skill.note || "").match(/<SelfSacrifice>/i);
            if (enemySacrifice) {
                battler.setHp(0);
                battler.performCollapse?.(); // 倒れる演出も必要なら追加
            }
 


            return;
        }
         else {
            //ここから味方の通常攻撃について
            const skillId = battler.attackSkillId?.() || 1;
            const skill = $dataSkills[skillId];
            const animId = skill.animationId; // ← ★ ここが抜けているとエラーになる
            const anim = $dataAnimations[animId];
            
            const rangeType = (skill.note.match(/<Range\s*:\s*(\w+)>/i)?.[1] || "melee").toLowerCase();
    
            const targets = battler.isActor()
                ? $gameTroop.aliveMembers()
                : $gameParty.aliveMembers();
    
            let candidateTargets = targets;
    
            if (rangeType === "melee") {
                const valid = targets.filter(t => t._gridX != null);
                const edgeX = battler.isActor()
                Math.min(...valid.map(t => t._gridX)) // アクターなら敵の一番前（左）
                candidateTargets = valid.filter(t => t._gridX === edgeX);
            }
    
            target = explicitTarget || candidateTargets[Math.floor(Math.random() * candidateTargets.length)];
            if (!target) return;
        }




        const note = skill?.note || "";
        const match = note.match(/<Repeat\s*:\s*(\d+)>/i);
        var skillMpCost = skill.mpCost || 0;


        if (match) {
            const repeatCount = Math.max(1, Number(match[1]));
            console.log(`🌀 ${skill.name} を ${repeatCount} 回繰り返します`);


            const action = new Game_Action(battler, false);
            action.setSkill(skill.id);
            var targets = Array.isArray(target) ? target : [target];
            console.log(`🌀 ${targets._gridX} の ${targets._gridY}`);
            var currentTarget = targets[0]; 




            const repeatAttack = async () => {
                for (let i = 0; i < repeatCount; i++) {

            const actor = battler;
            const action = new Game_Action(actor, false);
            const centerTarget = target; // ← 追加


            CustomSkillUtils.applySkillDamage(action, target, skill, actor, this, centerTarget, true).then(() => {
                return wait(500); // ← ここで0.3秒待つ
            }).then(() => {
                return window.LegendItemSystem.runLegendWeaponEffects(actor, centerTarget, skill, this);
            }).then(() => {
                return wait(500); // ← さらに0.3秒待つ
            }).then(() => {
                return window.LegendItemSystem.runLegendArmorEffects(actor, centerTarget, skill, this, skillMpCost);
            });


                    // 全滅確認
                    if ($gameTroop.isAllDead()) {
                        console.log("🛑 繰り返し中に全滅を検知、攻撃ループ停止");
                        break;
                    }
                    await new Promise(resolve => setTimeout(resolve, 500));  // 500ms待機                    if (!currentTarget.isAlive()) {
                                    let alivetargets = $gameTroop.aliveMembers();


                                   const valid = alivetargets.filter(t => t._gridX != null);
                                   const maxX = Math.max(...valid.map(t => t._gridX));
                                   
                                   alivetargets = valid.filter(t => t._gridX === maxX)
                                    const gy = target._gridY ?? 0; // 念のため null 対策
                                    let targetY=gy
                                    let targetX=maxX
                                    if(!findEnemyAt(targetX,targetY))targetY=targetY+1
                                    if(!findEnemyAt(targetX,targetY))targetY=targetY+1
                                    if(!findEnemyAt(targetX,targetY))targetY=targetY-3
                                    if(!findEnemyAt(targetX,targetY))targetY=targetY-1
                                    if(!findEnemyAt(targetX,targetY))targetX=targetX-1
                                    if(!findEnemyAt(targetX,targetY))targetY=gy
                                    if(!findEnemyAt(targetX,targetY))targetY=targetY+1
                                    if(!findEnemyAt(targetX,targetY))targetY=targetY+1
                                    if(!findEnemyAt(targetX,targetY))targetY=targetY-3
                                    if(!findEnemyAt(targetX,targetY))targetY=targetY-1
                                    if(!findEnemyAt(targetX,targetY))targetX=targetX-1
                                    if(!findEnemyAt(targetX,targetY))targetY=gy
                                    if(!findEnemyAt(targetX,targetY))targetY=targetY+1
                                    if(!findEnemyAt(targetX,targetY))targetY=targetY+1
                                    if(!findEnemyAt(targetX,targetY))targetY=targetY-3
                                    if(!findEnemyAt(targetX,targetY))targetY=targetY-1
                                    targets = valid.filter(t => t._gridX === targetX&&t._gridY === targetY);
                                    console.log(`🌀 ${targetX} と ${targetY}`);




            
                    }
                return;
                }
                repeatAttack();
            }else{
            const action = new Game_Action(battler, false);
            action.setSkill(skill.id);
            var targets = Array.isArray(target) ? target : [target];
            var currentTarget = target; 
                // アニメ再生
            const anim = $dataAnimations[skill.animationId];
            const key = `${target.isEnemy() ? "E" : "A"}:${target._gridX},${target._gridY}`;
            const cell = this._gridCellMap.get(key);
            if (anim && cell) {
                const dummy = new Sprite();
                dummy.x = cell.x + 48;
                dummy.y = cell.y + 48;
                this.addChild(dummy);


                const animation = new Sprite_Animation();
                animation.setup([dummy], anim, false, 0);
                this.addChild(animation);


                animation.onEnd = () => {
                    this.removeChild(animation);
                    this.removeChild(dummy);
                };
            }
            CustomSkillUtils.applySkillDamage(action, currentTarget, skill, battler, this, currentTarget, true).then(() => {
                return wait(500); // ← ここで0.3秒待つ
            }).then(() => {
                return window.LegendItemSystem.runLegendWeaponEffects(battler, currentTarget, skill, this);
            }).then(() => {
                return wait(500); // ← さらに0.3秒待つ
            }).then(() => {
                return window.LegendItemSystem.runLegendArmorEffects(battler, currentTarget, skill, this, skillMpCost);
            });
        // ▼ 反撃処理：反撃率があれば通常攻撃で即反撃
// 🛡 ステートID 10 を反撃状態とする
const COUNTER_STATE_IDS = [22, 92];


Game_Battler.prototype.itemCounterChance = function(item) {
    // いずれかのステートがあるかチェック
    const hasCounterState = COUNTER_STATE_IDS.some(id => this.isStateAffected(id));
    if (!hasCounterState) return 0;


    // ステートがある場合だけ反撃率を返す（例: traitsの積）
    return this.traitsPi(Game_BattlerBase.TRAIT_COUNTER);
};


const counterRate = target.itemCounterChance(skill);




if (Math.random() < counterRate) {
    const isAttackSkill = [1, 2].includes(skill.damage.type); 
    if(!isAttackSkill)return;


    setTimeout(() => {


    const counter = new Game_Action(target, true);
    counter.setAttack();
    counter.apply(attacker);
    const animId = $dataSkills[counter.item().id]?.animationId;
        const gx = attacker._gridX;
        const gy = attacker._gridY;
        const key = `${attacker.isEnemy() ? "E" : "A"}:${gx},${gy}`;
        const cell = this._gridCellMap.get(key);


        if (animId && cell) {
            const dummy = new Sprite();
            dummy.x = cell.x + 48;
            dummy.y = cell.y + 48;
            this.addChild(dummy);


            const animation = new Sprite_Animation();
            animation.setup([dummy], $dataAnimations[animId], false, 0);
            this.addChild(animation);


            animation.onEnd = () => {
                this.removeChild(animation);
                this.removeChild(dummy);
            };
        }




    const counterDmg = counter.makeDamageValue(attacker, false);
    attacker.gainHp(-counterDmg);
    
    this.addLog(localizedLogMessage("counter_message", target.name(), attacker.name(), counterDmg));
 }, 400);
}


        }
        this._gaugePaused = false;
        // 🧹 攻撃終了後：全グリッドセルのハイライト解除！
    this._gridCellMap.forEach(cell => {
    cell._isSelectable = false;
    cell._onSelect = null;
    cell.setBlendColor([0, 0, 0, 0]); // ← 見た目リセット（光を消す）
});






    }
    
    
    
startTargetSelection(battler) {
    this._selectingBattler = battler;


    // 通常攻撃スキルを取得
    const skillId = battler.attackSkillId();
    const skill = $dataSkills[skillId];


    const rangeMatch = skill.note.match(/<Range\s*:\s*(\w+)>/i);
    const rangeType = rangeMatch ? rangeMatch[1].toLowerCase() : null;


    const isActor = battler.isActor();
    const targets = isActor ? $gameTroop.aliveMembers() : $gameParty.aliveMembers();


    let candidateTargets = targets;
    if (isActor) {
        this._highlightedTargets = candidateTargets.filter(t => t.isEnemy());
    } else {
        this._highlightedTargets = []; // 敵行動時は無効化
    }


    console.log(`[DEBUG] 攻撃スキルID: ${skillId}, 名前: ${skill?.name} レンジタイプ: ${rangeType}`);


    if (rangeType === "melee") {
        const valid = targets.filter(t => t._gridX != null);
        if (valid.length === 0) return;


        const edgeX = isActor
            ? Math.max(...valid.map(t => t._gridX))  // 敵側：最前列
            : Math.min(...valid.map(t => t._gridX)); // 味方側：最前列


        candidateTargets = valid.filter(t => t._gridX === edgeX);
    }


    // ✅ 対象が1体だけなら自動実行
if (candidateTargets.length === 1) {
    const target = candidateTargets[0];
    const action = new Game_Action(battler, false);
    action.setSkill(1);
    const actor = battler;
    const centerTarget = target;
    const skillMpCost = skill.mpCost || 0;
    const animationId = skill.animationId || 0;
    const scene = SceneManager._scene;


    this._selectingBattler = null;
    this._isCommandOpen = false;
    this._cooldown.set(battler, true);


    // 🎬 アニメーション演出（ターゲット位置に再生）
    const gx = target._gridX;
    const gy = target._gridY;
    const key = `${target.isEnemy() ? "E" : "A"}:${gx},${gy}`;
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


    // 📦 ダメージ処理 → 武器効果 → 防具効果（間に待機あり）
    CustomSkillUtils.applySkillDamage(action, target, skill, actor, this, centerTarget, true).then(() => {
        return wait(500);
    }).then(() => {
        return window.LegendItemSystem.runLegendWeaponEffects(actor, centerTarget, skill, this);
    }).then(() => {
        return wait(500);
    }).then(() => {
        return window.LegendItemSystem.runLegendArmorEffects(actor, centerTarget, skill, this, skillMpCost);
    });


    setTimeout(() => this.resetGauge(battler), 500);
    this._gaugePaused = false;
    return;
}






      
    
        // 🆕 グリッドセル側ハイライト
        this._gridCellMap.forEach((cell, key) => {
            const [side, coord] = key.split(":");
            if (side === (battler.isActor() ? "E" : "A")) {
                const [gx, gy] = coord.split(",").map(Number);
                const target = candidateTargets.find(t => t._gridX === gx && t._gridY === gy);
                if (target) {
                    cell._isSelectable = true;
                    cell._onSelect = () => {
                        this.onGridSelected(gx, gy); // ← これ OK？
                    };
                    
                    cell.setBlendColor([255, 255, 0, 64]);
                }
            }
        });
    }
            


    resetGauge(battler) {
        this._gauge.set(battler, 0);
        this._cooldown.set(battler, false);
        this._skillAlreadyApplied = false;


    }


    addLog(text) {
        this._logWindow?.addLog(text); // ← 安全に null チェック付きで呼ぶ
    }


    onGridSelected(gx, gy) {
        const battler = this._selectingBattler;
        if (!battler) return;
    
        const candidates = battler.isActor() ? $gameTroop.aliveMembers() : $gameParty.aliveMembers();
        const target = candidates.find(t => t._gridX === gx && t._gridY === gy);
    
        if (!target) {
            console.warn(`[WARN] 選択されたマス (${gx},${gy}) にバトラーがいないので中止します`);
            return; // ← ここで止めて安全！
        }
    
        this._selectingBattler = null;
        this._isCommandOpen = false;
        this._cooldown.set(battler, true);
    
        this.performAction(battler, target); // ← target は null じゃないと保証される！




        this._sprites.forEach(entry => {
            entry.sprite.opacity = 255;
        });


    
        setTimeout(() => {
            this.resetGauge(battler);
        }, 500);
    }
    
    
        
    


    startBattle() {
        $gameParty.members().forEach((actor, i) => {
            if (actor._gridX == null || actor._gridY == null) {
                actor._gridX = i % 3;
                actor._gridY = Math.floor(i / 3);
            }
        });

        // スイッチ1をオフにする
        $gameSwitches.setValue(1, false);
        const troopId = $gameTemp._customBattleTroopId ?? 1;
        console.log("[DEBUG] 選択されたtroopId:", troopId);
        console.log("[DEBUG] $dataTroops[troopId]:", $dataTroops[troopId]);
    
        $gameTroop.setup(troopId);
        setTimeout(() => {
            this._totalExp = $gameTroop.members().reduce((sum, enemy) => sum + (enemy?.exp() || 0), 0);
            this._totalGold = $gameTroop.members().reduce((sum, enemy) => sum + (enemy?.gold() || 0), 0);
            console.log("[DEBUG] totalExp (delayed):", this._totalExp);
        }, 0);
        
        $gameTroop.makeUniqueNames();
    
        console.log("[DEBUG] $gameTroop.members():", $gameTroop.members());
    
        $gameTroop.members().forEach((enemy, i) => {
            console.log(`[DEBUG] enemy[${i}] ID=${enemy.enemyId()}, name=${enemy.name()}, exp=${enemy.exp()}`);
        });
           
        this._gauge = new Map();
        this._cooldown = new Map();
        this._readyQueue = [];


        const allBattlers = $gameParty.battleMembers().concat($gameTroop.members());
        allBattlers.forEach(battler => {
            const initial = Math.random() * 0.8; // 0.0～0.8 のランダム初期値
            this._gauge.set(battler, initial);
            this._cooldown.set(battler, false);
        });
    
        // 座標
        $gameTroop.members().forEach((enemy, i) => {
            const note = enemy.enemy().note ?? "";
            const match = note.match(/<Grid\s*:\s*(\d+)\s*,\s*(\d+)>/i);
            if (match) {
                enemy._gridX = Number(match[1]);
                enemy._gridY = Number(match[2]);
            } else {
                enemy._gridX = i % 3;
                enemy._gridY = Math.floor(i / 3);
            }
        });
    }
    


endBattle(isVictory = true) {

    this._sprites.forEach(entry => {
        if (entry.battler.isActor() && entry.battler.isDead()) {
            entry.sprite.update = function () {}; // グラ更新停止
        }
    });

    // 共通後処理
    $gameParty.members().forEach(actor => {
        actor.clearStates();
        actor.clearBuffs();
        actor.removeState(GUARD_STATE_ID);
    });
    $gameTroop.members().forEach(enemy => {
        enemy.clearStates();
        enemy.clearBuffs();
    });

    if (!isVictory) {

        let forcedTimeout = setTimeout(() => {
            if (SceneManager._scene._logWindow?.close) {
                SceneManager._scene._logWindow.close();
            }
            SceneManager.pop();
        }, 7000);

        this.waitForAnimationsThen(() => {
            clearTimeout(forcedTimeout);
            if (SceneManager._scene._logWindow?.close) {
                SceneManager._scene._logWindow.close();
            }
            SceneManager.goto(Scene_Map);
        });
        return;
    }



    // ▼ 勝利時の報酬処理
    const rewards = this._battleRewards || { exp: 0, gold: 0, items: [] };
    $gameParty.gainGold(this._totalGold);
    $gameParty.allMembers().forEach(actor => actor.gainExp(this._totalExp));
    rewards.items.forEach(item => item && $gameParty.gainItem(item, 1));

    const msg = new Sprite(new Bitmap(Graphics.width, 96));
    msg.bitmap.fontSize = 24;
    msg.bitmap.textColor = "white";
    msg.bitmap.outlineColor = "black";
    let text = `Win！ EXP+${(this._totalExp)} G+${(this._totalGold)}`;
    if (rewards.items.length > 0) {
        const itemNames = rewards.items.map(item => item?.name || "").filter(name => name).join(" / ");
        text += `\n入手: ${itemNames}`;
    }
    msg.bitmap.drawText(text, 0, 0, Graphics.width, 96, "center");
    msg.y = Graphics.height / 2 - 48;
    msg.z = 100;
    this.addChild(msg);
    // スイッチ1をオンにする
    $gameSwitches.setValue(1, true);

    // アニメ終了待機
    let forcedTimeout = setTimeout(() => {
        console.warn("[保険] 戦闘アニメが終了しないため、強制終了");
                    if (SceneManager._scene._logWindow?.close) {
                SceneManager._scene._logWindow.close();
            }
        SceneManager.goto(Scene_Map);
    }, 7000);

    this.waitForAnimationsThen(() => {
        clearTimeout(forcedTimeout);
                    if (SceneManager._scene._logWindow?.close) {
                SceneManager._scene._logWindow.close();
            }
        SceneManager.goto(Scene_Map);
    });
}

        
}

Scene_CustomBattle.prototype.waitForAnimationsThen = function(callback) {
        const isPlayingAnimation = () => {
            return this.children.some(child =>
                (child instanceof Sprite_Animation || child instanceof Sprite_AnimationMV) &&
                child.isPlaying?.()
            );
        };


        const check = () => {
            if (!isPlayingAnimation()) {
                callback();
            } else {
                setTimeout(check, 100); // 再確認（10fpsくらいでチェック）
            }
        };


        check();
    };




    window.Scene_CustomBattle_startTargetSelection = function(battler) {
        const scene = SceneManager._scene;
        if (scene instanceof Scene_CustomBattle && scene.startTargetSelection) {
            scene.startTargetSelection(battler);
        }
    };


    function getAbsorbElementIds(battler) {
    const traitObjects = battler.traitObjects?.() ?? [];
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


if (typeof Game_Battler.prototype.itemCounterChance !== "function") {
    Game_Battler.prototype.itemCounterChance = function(item) {
        return this.traitsPi(Game_BattlerBase.TRAIT_COUNTER);
    };
}


class Window_ScrollableLog extends Window_Base {
    constructor(rect) {
        super(rect);
        this._logLines = [];
        this._scrollY = 0;
        this.refresh();
    }


addLog(text) {
    const wrappedLines = this.wrapByCharWidth(text, 60);
    const lines = wrappedLines.split("\n");
    for (const line of lines) {
        this._logLines.push(line);
    }
    while (this._logLines.length > 100) this._logLines.shift();
    this.refresh();


    // ↓ 1フレーム後にスクロールさせる（描画が完了してから）
    requestAnimationFrame(() => {
        this.scrollToBottom();
        this.refresh(); // ← 念のため再描画
    });
}

wrapByCharWidth(text, maxWidth) {
    const result = [];
    let line = "";
    let width = 0;

    for (let i = 0; i < text.length; i++) {
        const c = text[i];
        const isFullWidth = c.match(/[^\x00-\x7F]/); // 全角文字判定
        const charWidth = isFullWidth ? 2 : 1;

        if (width + charWidth > maxWidth) {
            result.push(line);
            line = "";
            width = 0;
        }

        line += c;
        width += charWidth;
    }

    if (line) result.push(line);
    return result.join("\n");
}



    refresh() {
        this.contents.clear();
        this.contents.fontSize = 20;


        for (let i = 0; i < this._logLines.length; i++) {
            const y = i * this.lineHeight() - this._scrollY;
            if (y >= -this.lineHeight() && y <= this.height) {
                this.drawTextEx(this._logLines[i], 0, y);
            }
        }
    }


    lineHeight() {
        return 24;
    }


    scrollToBottom() {
        const totalHeight = this._logLines.length * this.lineHeight();
        const maxScroll = Math.max(0, totalHeight - this.contentsHeight());
        this._scrollY = maxScroll;
    }


update() {
    super.update();
    const dy = TouchInput.wheelY;
    if (dy !== 0) {
        const deltaLines = Math.sign(dy); // 上下どちらかに1行
        const newY = this._scrollY + deltaLines * this.lineHeight();
        const maxScroll = Math.max(0, this._logLines.length * this.lineHeight() - this.contentsHeight());
        this._scrollY = Math.max(0, Math.min(newY, maxScroll));
        this.refresh();
    }
}




    contentsHeight() {
        return this.height - this.padding * 2;
    }
}

// update に死体監視処理を追加
const _Scene_CustomBattle_update = Scene_CustomBattle.prototype.update;
Scene_CustomBattle.prototype.update = function () {
    _Scene_CustomBattle_update.call(this);
    this.updateDeadEnemyCleanup();

    if (this._battleEnded) return;

    const self = this;

    // プレイヤー全滅チェック
    const allPartyDead = $gameParty.battleMembers().every(a => a.isDead());
    if (allPartyDead) {
        this._battleEnded = true;
        this.addLog(getLangText("all_dead_message"));

        setTimeout(() => {
            if (self._battleEnded && $gameParty.battleMembers().every(a => a.isDead())) {
                self.addLog(getLangText("defeat_message"));
                self.endBattle(false);
            } else {
                self._battleEnded = false;
                self.addLog(getLangText("stand_up_again_message"));
            }
        }, 100);
        return;
    }

    // 敵全滅チェック
    const allEnemiesDead = $gameTroop.aliveMembers().length === 0;
    if (allEnemiesDead) {
        this._battleEnded = true;
        this.addLog(getLangText("all_enemies_defeated"));

        setTimeout(() => {
            if (self._battleEnded && $gameTroop.aliveMembers().length === 0) {
                self.addLog(getLangText("victory_message"));
                self.endBattle(true);
                } else {
                self._battleEnded = false;
                self.addLog(getLangText("enemies_remain_message"));
            }
        }, 100);
    }
};





// 死んだ敵を自動で消す処理
Scene_CustomBattle.prototype.updateDeadEnemyCleanup = function () {
    const enemies = $gameTroop.members();

    for (const enemy of enemies) {
        if (enemy.hp <= 0 && !enemy._removedVisuals) {
            enemy._removedVisuals = true; // 2度処理されないようにフラグセット

            const wrapper = this._effectWrapperMap?.get(enemy);
            if (wrapper) {
                // 演出：フェードアウト＋スケールダウン
                const sprite = wrapper; // 通常 wrapper 自体がスプライトの親
                const duration = 30;

                sprite._fadeCount = 0;
                sprite.update = function () {
                    Sprite.prototype.update.call(this);
                    this._fadeCount++;
                    const rate = this._fadeCount / duration;
                    this.alpha = 1 - rate;
                    this.scale.x = this.scale.y = 1 - rate * 0.2;

                    if (this._fadeCount >= duration) {
                        if (this.parent) this.parent.removeChild(this);
                    }
                };
            }

            // 効果音再生（Collapse2 や MonsterCollapse など）
            AudioManager.playSe({ name: "Battle2", volume: 50, pitch: 100, pan: 0 });

            // HPバーやゲージUI削除
            const ui = this._enemyUIMapping?.get(enemy);
            if (ui) {
                ui.forEach(spr => {
                    if (spr && spr.parent) {
                        spr._fadeCount = 0;
                        spr.update = function () {
                            Sprite.prototype.update.call(this);
                            this._fadeCount++;
                            const rate = this._fadeCount / 20;
                            this.alpha = 1 - rate;
                            if (this._fadeCount >= 20 && this.parent) {
                                this.parent.removeChild(this);
                            }
                        };
                    }
                });
                this._enemyUIMapping.delete(enemy);
            }

            // troop からも除外
            $gameTroop._enemies = $gameTroop._enemies.filter(e => e.hp > 0 || e !== enemy);

            console.log(`[FADE OUT] ${enemy.name()} のビジュアル削除処理を開始`);
        }
    }
};

//グリッド定義
Sprite_Actor.prototype.setGridPosition = function (gridX, gridY) {
  const scene = SceneManager._scene;
  if (scene && scene._gridCellMap) {
    const key = `A:${gridX},${gridY}`;
    const cell = scene._gridCellMap.get(key);
    if (cell) {
      this.x = cell.x;
      this.y = cell.y;
    }
  }
};




//吸血鬼　契約スキル演出
Scene_CustomBattle.prototype.showContractPulse = function(vampire, ally) {
    const vampireSprite = this._sprites.find(s => s.battler === vampire);
    const allySprite = this._sprites.find(s => s.battler === ally);
    if (!vampireSprite || !allySprite) return;


    const bmp = new Bitmap(96, 96);
    bmp.context.beginPath();
    bmp.context.arc(48, 48, 40, 0, Math.PI * 2);
    bmp.context.fillStyle = "rgba(255, 0, 0, 0.3)";
    bmp.context.fill();
    bmp._baseTexture.update();


    const sprite = new Sprite(bmp);
    sprite.anchor.set(0.5, 0.5);
    sprite.x = vampireSprite.x;
    sprite.y = vampireSprite.y;
    sprite.scale.set(0.1);
    sprite.opacity = 255;
    this.addChild(sprite);


    const dx = allySprite.x - sprite.x;
    const dy = allySprite.y - sprite.y;
    const distance = Math.sqrt(dx * dx + dy * dy);
    const maxScale = distance / 48;


    let frame = 0;
    sprite.update = function () {
        frame++;
        const t = frame / 30;
        sprite.scale.set(0.1 + (maxScale - 0.1) * t);
        sprite.opacity = 255 * (1 - t);
        if (frame >= 30) sprite.parent.removeChild(sprite);
    };


    this._sprites.push(sprite);
};
//敵を単体ずつ呼び出すシステム
Scene_CustomBattle.prototype.createSingleEnemyAsync = function(enemy) {
    return new Promise(resolve => {
        if (!enemy || enemy.hp <= 0) return resolve();


        const bmp = ImageManager.loadEnemy(enemy.battlerName(), enemy.battlerHue());
        bmp.addLoadListener(() => {
            const spr = new Sprite(bmp);
            spr.anchor.set(0.5, 1);


            const gx = enemy._gridX ?? 0;
            const gy = enemy._gridY ?? 0;
            const gz = gy;
            enemy._gridX = gx;
            enemy._gridY = gy;
            enemy._gridZ = gz;


            const cellSize = 96;
            const gridOffsetX = 48;
            const gridOffsetY = 96;


            spr.x = gridOffsetX + gx * cellSize + cellSize / 2;
            spr.y = gridOffsetY + gy * cellSize + cellSize / 2;


            const wrapper = new Sprite();
            wrapper.addChild(spr);
            SceneManager._scene.addChild(wrapper);


            const stateIcon = new Sprite_State(enemy);
            stateIcon.x = spr.x;
            stateIcon.y = spr.y;
            wrapper.addChild(stateIcon);


            SceneManager._scene._effectWrapperMap.set(enemy, wrapper);
            SceneManager._scene._enemySprites.push(wrapper);


            const tpb = new Sprite_TpbGauge(enemy, SceneManager._scene._gauge);
            tpb.x = spr.x - 32;
            tpb.y = spr.y + 30;
            SceneManager._scene.addChildAt(tpb, SceneManager._scene.children.length);


            const hpDisplay = new Sprite(new Bitmap(80, 24));
            hpDisplay.x = spr.x - 40;
            hpDisplay.y = spr.y + 4;
            hpDisplay.update = function() {
                const hpRate = enemy.hp / enemy.mhp;
                this.bitmap.clear();
                this.bitmap.fillRect(0, 0, 80, 8, "rgba(0,0,0,0.5)");
                this.bitmap.fillRect(0, 0, 80 * hpRate, 8, "crimson");
                this.bitmap.textColor = "white";
                this.bitmap.drawText(`${enemy.hp}/${enemy.mhp}`, 0, 8, 80, 16, "center");
            };
            hpDisplay.update();
            SceneManager._scene.addChildAt(hpDisplay, SceneManager._scene.children.length);


            const uiSprites = [wrapper, stateIcon, tpb, hpDisplay];
            SceneManager._scene._enemyUIMapping.set(enemy, uiSprites);


            resolve();
        });
    });
};


//最初の敵グループ呼び出し
Scene_CustomBattle.prototype.createEnemies = async function() {
    this._enemySprites = [];
    this._enemyUIMapping = new Map();


    const loadPromises = [];


    for (const enemy of $gameTroop.members()) {
        if (enemy.hp <= 0) continue;


        const p = new Promise(resolve => {
            const bmp = ImageManager.loadEnemy(enemy.battlerName(), enemy.battlerHue());
            bmp.addLoadListener(() => {
                const spr = new Sprite(bmp);
                spr.anchor.set(0.5, 1);


                const gx = enemy._gridX ?? 0;
                const gy = enemy._gridY ?? 0;
                const gz = gy;


                enemy._gridX = gx;
                enemy._gridY = gy;
                enemy._gridZ = gz;


                const cellSize = 96;
                const gridOffsetX = 48;
                const gridOffsetY = 96;


                spr.x = gridOffsetX + gx * cellSize + cellSize / 2;
                spr.y = gridOffsetY + gy * cellSize + cellSize / 2;


                const wrapper = new Sprite();
                wrapper.addChild(spr);
                this.addChild(wrapper);


                const stateIcon = new Sprite_State(enemy);
                stateIcon.x = spr.x;
                stateIcon.y = spr.y;
                wrapper.addChild(stateIcon);


                this._effectWrapperMap.set(enemy, wrapper);
                this._enemySprites.push(wrapper);


                const tpb = new Sprite_TpbGauge(enemy, this._gauge);
                tpb.x = spr.x - 32;
                tpb.y = spr.y + 30;
                this.addChildAt(tpb, this.children.length);


                const hpDisplay = new Sprite(new Bitmap(80, 24));
                hpDisplay.x = spr.x - 40;
                hpDisplay.y = spr.y + 4;
                hpDisplay.update = function() {
                    const hpRate = enemy.hp / enemy.mhp;
                    this.bitmap.clear();
                    this.bitmap.fillRect(0, 0, 80, 8, "rgba(0,0,0,0.5)");
                    this.bitmap.fillRect(0, 0, 80 * hpRate, 8, "crimson");
                    this.bitmap.textColor = "white";
                    this.bitmap.drawText(`${enemy.hp}/${enemy.mhp}`, 0, 8, 80, 16, "center");
                };
                hpDisplay.update();
                this.addChildAt(hpDisplay, this.children.length);


                const uiSprites = [wrapper, stateIcon, tpb, hpDisplay];
                this._enemyUIMapping.set(enemy, uiSprites);


                resolve();
            });
        });


        loadPromises.push(p);
    }


    await Promise.all(loadPromises);


    const enemies = $gameTroop.members().slice();
    enemies.sort((b, a) => (b._gridZ ?? 0) - (a._gridZ ?? 0));


    for (const enemy of enemies) {
        const wrapper = this._effectWrapperMap.get(enemy);
        if (wrapper && wrapper.parent) {
            this.removeChild(wrapper);
            this.addChild(wrapper);
        }
    }


    console.log("=== [DEBUG] 敵の座標とZ情報一覧 ===");
    $gameTroop.members().forEach(enemy => {
        if (enemy && enemy.isAlive()) {
            console.log(`${enemy.name()} → X:${enemy._gridX} / Y:${enemy._gridY} / Z:${enemy._gridZ}`);
        }
    });
};

const _Game_Interpreter_setupReservedCommonEvent = Game_Interpreter.prototype.setupReservedCommonEvent;
Game_Interpreter.prototype.setupReservedCommonEvent = function() {
    if ($gameMap._interpreter?._skipDueToBattleLoss) {
        console.log("⚠️ 敗北イベントスキップ");
        $gameMap._interpreter._skipDueToBattleLoss = false;
        return false; // イベントをキャンセル
    }

    return _Game_Interpreter_setupReservedCommonEvent.call(this);
};

const _Game_Interpreter_setup = Game_Interpreter.prototype.setup;
Game_Interpreter.prototype.setup = function(list, eventId) {
    if (this === $gameMap._interpreter && this._skipDueToBattleLoss) {
        console.log("⚠️ 敗北イベントスキップ（通常イベント）");
        this._skipDueToBattleLoss = false;
        this._list = [];
        return;
    }
    _Game_Interpreter_setup.call(this, list, eventId);
};

window.localizedLogMessage = function(key, ...args) {
    const template = getLangText(key);
    return template.replace(/%(\d+)/g, (_, n) => args[parseInt(n) - 1] || "");
};



// 名前ラベル更新専用メソッド
Scene_CustomBattle.prototype.updateActorNameLabel = function() {
    if (this._actorNameLabel && this._selectedActor) {
        const bmp = this._actorNameLabel.bitmap;
        bmp.clear();
        bmp.fontSize = 24;
        bmp.textColor = "white";
        bmp.drawText(this._selectedActor.name(), 0, 0, 120, 32, "center");
    }
};