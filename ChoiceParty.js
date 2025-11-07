/*:
 * @target MZ
 * @plugindesc パーティ編成用のカスタムグリッド画面（最大27人）を表示します。
 * @author あなた
 *
 * @help PartyFormation.js
 *
 * イベントで以下のように呼び出してください：
 *
 *   Script：SceneManager.push(Scene_PartyFormation);
 * @command CheckRecruited
 * @text 加入判定
 * @desc 指定アクターが加入済みかどうかを判定し、変数に結果を格納します（1: 加入済み, 0: 未加入）
 *
 * @arg ActorId
 * @type actor
 * @text アクターID
 * @desc 判定対象のアクター

 * @arg VariableId
 * @type variable
 * @text 結果格納用の変数ID
 * @desc 判定結果（1: 加入済み, 0: 未加入）を格納する変数ID
 */

(() => {

    // 最大パーティ人数
const MAX_PARTY_SIZE = 4;

const _Game_Party_addActor = Game_Party.prototype.addActor;
Game_Party.prototype.addActor = function(actorId) {
    if (this._actors.includes(actorId)) return;

    if (this.members().length >= MAX_PARTY_SIZE) {
        // 加入せず、待機メンバー扱いにする
        const actor = $gameActors.actor(actorId);
        actor._isRecruited = true; // ★ 募集済みフラグは立てる
        console.log(`[INFO] ${actor.name()} はパーティに入らず控えに追加`);
    } else {
        _Game_Party_addActor.call(this, actorId);
        const actor = $gameActors.actor(actorId);
        actor._isRecruited = true;
        console.log(`[INFO] ${actor.name()} をパーティに追加`);
    }
};


    class Sprite_CandidateList extends Sprite {
        constructor(width, height) {
            super(new Bitmap(width, height));
            this._scrollY = 0;
            this._contentHeight = 0;
            this._items = [];
        }
    
        clearItems() {
            this._items.forEach(item => this.removeChild(item));
            this._items = [];
            this._scrollY = 0;
            this._contentHeight = 0;
        }
    
        addCandidateSprite(sprite) {
            this._items.push(sprite);
            this.addChild(sprite);
            this._contentHeight = Math.max(this._contentHeight, sprite.y + sprite.height + 20);
        }
    
        update() {
            super.update();
    
            // スクロール処理
            const dy = TouchInput.wheelY;
            if (dy !== 0) {
                this._scrollY += dy;
                const maxScroll = Math.max(0, this._contentHeight - this.height);
                this._scrollY = Math.max(0, Math.min(this._scrollY, maxScroll));
    
                this._items.forEach(sprite => {
                    sprite.y = sprite._originalY - this._scrollY;
                });
            }
        }
    }
    

    class Scene_PartyFormation extends Scene_MenuBase {
        create() {
            // 初期パーティのアクターを強制的に仲間扱いに
            for (const actor of $gameParty.members()) {
                actor._isRecruited = true;
            }

            super.create();
            this._selectedActors = $gameParty.members().map(a => a.actorId());
            this._allActors = $dataActors.map((_, i) => i).filter(id => $gameActors.actor(id));
            this._actorSprites = [];
            this._candidatePanel = new Sprite_CandidateList(432, 624);
            this._candidatePanel.x = 384;
            this.addChild(this._candidatePanel);
            this.drawLayout();
            this.drawPartyGrid();
            this.drawCandidateGrid();
            this._cancelButton && this._cancelButton.hide();

        }
    
        drawLayout() {
            this._leftPanel = new Sprite(new Bitmap(384, 624));
            this._rightPanel = new Sprite(new Bitmap(432, 624));
    
            this._leftPanel.x = 0;
            this._rightPanel.x = 384;
    
            this.addChild(this._leftPanel);
            this.addChild(this._rightPanel);
    
            this.drawPartyGrid();
            this.drawCandidateGrid();
            this.createDepartureButton();

        }
    
        drawPartyGrid() {
            this._leftPanel.bitmap.clear();
            this._leftPanel.bitmap.fontSize = 18;
            this._leftPanel.bitmap.drawText(getLangText("current_party"), 0, 0, 384, 32, "center");

        
            // 既存の左側スプライト削除
            this._actorSprites = this._actorSprites.filter(sprite => {
                if (sprite._partySide) {
                    this.removeChild(sprite);
                    return false;
                }
                return true;
            });
        
            for (let i = 0; i < 4; i++) {
                const actorId = this._selectedActors[i];
                if (!actorId) continue;
                const actor = $gameActors.actor(actorId);
                const x = 32;
                const y = 48 + i * 140;
        
                const sprite = this.createActorSprite(actor, x, y);
                sprite._partySide = true;
                this._actorSprites.push(sprite);
                this.addChild(sprite);
            }
        }
        
         
    
        addActorToParty(actor) {
            if (!actor._isRecruited) {
               
                return;
            }
        
            if (this._selectedActors.includes(actor.actorId())) {
                return;
            }
        
            if (this._selectedActors.length >= 4) {
               
                return;
            }
        
            this._selectedActors.push(actor.actorId());
            SoundManager.playOk();
            this.drawPartyGrid();
            this.drawCandidateGrid(); // ← ✅ 追加！
        }
        
        removeActorFromParty(actor) {
            const index = this._selectedActors.indexOf(actor.actorId());
            if (index >= 0) {
                this._selectedActors.splice(index, 1);
                $gameParty.removeActor(actor.actorId()); // ← これを追加！
                SoundManager.playCancel();
                this.drawPartyGrid();
                this.drawCandidateGrid();
            }
        }

            
            drawCandidateGrid() {
                const bmp = this._rightPanel.bitmap;
                bmp.clear();
                bmp.fontSize = 18;
                bmp.drawText(getLangText("reserve_members"), 0, 0, 432, 32, "center");

            
                this._candidatePanel.clearItems();
            
                const candidateActors = $gameActors._data.filter(actor =>
                    actor && actor.actorId() <= 23 && (
                        !actor._isRecruited ||
                        (actor._isRecruited && !this._selectedActors.includes(actor.actorId()))
                    )
                );
            
                candidateActors.forEach((actor, i) => {
                    const col = i % 3;
                    const row = Math.floor(i / 3);
                    const x = 16 + col * 140;
                    const y = 48 + row * 140;
                    const sprite = this.createActorSprite(actor, x, y);
                    sprite._originalY = y;
                    sprite._partySide = false;
                    this._actorSprites.push(sprite);
                    this._candidatePanel.addCandidateSprite(sprite);
                });
            }
            
            
            
            
    
            createActorSprite(actor, x, y, isSelected = false) {
                const base = $dataActors[actor.actorId()];
               if (base && base.meta) actor.meta = base.meta;
                const isRecruited = actor._isRecruited;
                const faceName = actor.characterName() || "";
                const faceIndex = actor.characterIndex() || 0;
                const bitmap = ImageManager.loadCharacter(faceName);
            
                const pw = 48;
                const ph = 48;
                const sx = (faceIndex % 4) * 3 * pw;
                const sy = Math.floor(faceIndex / 4) * 4 * ph;
            
                const sprite = new Sprite(new Bitmap(120, 100));
                sprite.x = x;
                sprite.y = y;
                sprite._actor = actor;
                sprite.width = sprite.bitmap.width;
                sprite.height = sprite.bitmap.height;
                
                // ✅ 正確なisPartySide判定（候補者リスト内でも機能する）
                const globalX = x + (this._candidatePanel?.x || 0);
                const isPartySide = globalX < 384;
                sprite._partySide = isPartySide;
                
                const isSelectedActor = this._selectedActors.includes(actor.actorId());
            
                bitmap.addLoadListener(() => {
                    sprite.bitmap.blt(bitmap, sx, sy, pw, ph, 0, 0);
                });
            
                // 名前描画の直前に色・サイズを明示することで上書きを防止
                sprite.bitmap.fontSize = 18;

                if (isPartySide) {
                    sprite.bitmap.textColor = "white";
                } else {
                    if (!isRecruited) {
                        sprite.bitmap.textColor = "gray";
                    } else {
                        sprite.bitmap.textColor = "white";
                    }
                }

                sprite.bitmap.drawText(actor.name(), 0, 52, 120, 24, "left");

                // ヒント描画（未加入者のみ）
                if (!isRecruited) {
                    sprite.bitmap.fontSize = 14;
                    sprite.bitmap.textColor = "gray";

                    // JoinHint を翻訳キーとして使用
                    const hintKey = actor.meta?.JoinHint;
                    const hintText = hintKey ? getLangText("joinHint_" + getJoinHintId(hintKey)) : getLangText("joinHint_unknown");
                    sprite.bitmap.drawText(hintText, 0, 72, 120, 20, "left");
                }




            
                sprite.setInteractive = true;
                sprite.update = () => {
                    Sprite.prototype.update.call(sprite);
                
                    if (window.TouchInput.isTriggered()) {
                        const globalX = sprite.x + (sprite.parent?.x || 0);
                        const globalY = sprite.y + (sprite.parent?.y || 0);
                    
                        const localX = window.TouchInput.x - globalX;
                        const localY = window.TouchInput.y - globalY;
                    
                        const inBounds =
                            localX >= 0 && localX < 48 &&
                            localY >= 0 && localY < 48;
                    
                        if (inBounds) {
                            if (!sprite._partySide) {
                                this.addActorToParty(sprite._actor);
                            } else {
                                this.removeActorFromParty(sprite._actor);
                            }
                        }
                    }
                    
                };
                
                
                
            
                return sprite;
            }
            
                        
    
        onActorSpriteClicked(actor) {
            if (!actor._isRecruited) {
                SoundManager.playBuzzer();
                return;
            }
    
            const index = this._selectedActors.indexOf(actor.actorId());
            if (index >= 0) {
                this._selectedActors.splice(index, 1);
            } else {
                if (this._selectedActors.length < 4) {
                    this._selectedActors.push(actor.actorId());
                } else {
                    SoundManager.playBuzzer();
                    return;
                }
            }
    
            SoundManager.playOk();
            this.drawPartyGrid();
        }

        createDepartureButton() {
            const button = new Sprite(new Bitmap(120, 40));
            button.bitmap.fillRect(0, 0, 120, 40, "rgba(0,0,0,0.6)");
            button.bitmap.textColor = "white";
            button.bitmap.drawText(getLangText("depart"), 0, 0, 120, 40, "center");
            button.x = (Graphics.width - 120) / 2;
            button.y = Graphics.height - 54;
        
            button.update = () => {
                Sprite.prototype.update.call(button);
                if (TouchInput.isTriggered()) {
                    const tx = TouchInput.x;
                    const ty = TouchInput.y;
                    if (tx >= button.x && tx < button.x + 120 && ty >= button.y && ty < button.y + 40) {
                        this.onDeparture();
                    }
                }
            };
        
            this.addChild(button);
            this._actorSprites.push(button);
        }
        
        onDeparture() {
            if (this._selectedActors.length === 0) {
                SoundManager.playBuzzer();
                return;
            }
        
            const newParty = this._selectedActors.map(id => $gameActors.actor(id)).filter(a => !!a);
            const validIds = newParty.map(actor => actor.actorId());
        
            if (validIds.length === 0) {
                console.warn("パーティに有効なアクターがいません！");
                SoundManager.playBuzzer();
                return;
            }
        
            $gameParty._actors = [validIds[0]];
        
            for (let i = 1; i < validIds.length; i++) {
                $gameParty.addActor(validIds[i]);
            }
        
            $gamePlayer.refresh(); // ← これは必要なら
        
            console.log("出発パーティ:", $gameParty.members().map(a => a.name()));
            SoundManager.playOk();
            SceneManager.goto(Scene_Map);

        }
        
        
        
        
    
        update() {
            super.update();
        
            if (TouchInput.isTriggered() && !this._inputLocked) {
                const tx = TouchInput.x;
                const ty = TouchInput.y;
        
                const hitSprite = this._actorSprites.find(sprite => {
                    if (!sprite._actor) return false; // 出発ボタンなどは無視
        
                    const localX = tx - sprite.x;
                    const localY = ty - sprite.y;
        
                    return (
                        localX >= 36 && localX < 84 &&
                        localY >= 0 && localY < 48
                    );
                });
        
                if (hitSprite) {
                    if (tx<384) {
                        this.removeActorFromParty(hitSprite._actor);
                    } else {
                        this.addActorToParty(hitSprite._actor);
                    }
        
                    this._inputLocked = true;
                    setTimeout(() => { this._inputLocked = false; }, 50);
                }
            }
        }
                
        
    }
    
    window.Scene_PartyFormation = Scene_PartyFormation;
    // ▼ プラグインコマンド：CheckRecruited（アクターが仲間になっているか）を確認
        PluginManager.registerCommand("PartyFormation", "CheckRecruited", args => {
            const actorId = Number(args.ActorId);
            const variableId = Number(args.VariableId);
            const actor = $gameActors.actor(actorId);
            const recruited = actor && actor._isRecruited ? 1 : 0;
            $gameVariables.setValue(variableId, recruited);
        });

    

    
    })();
    function getJoinHintId(hint) {
    const hintMap = {
        "最初からいる": 1,
        "グレンの北西": 2,
        "グレンの南": 3,
        "グレンの南西遠め": 4,
        "グレンの南東オアシス": 5,
        "山越えの塔にいる": 6,
        "神殿にいる": 7,
        "ピラミッドにいる": 8,
        "港町にいる": 9,
        "海の渦にいる": 10,
        "北東の大陸の毒沼にいる": 11,
        "北東の大陸の中央の廃墟にいる": 12,
        "北東の大陸の中央の城にいる": 13,
        "北東の大陸の東端にいる": 14,
        "南西の大陸の病の村にいる": 15,
        "南西の大陸のトカゲの城にいる": 16,
        "南西の大陸の幽霊の村にいる": 17,
        "南西の大陸のドラゴンの城にいる": 18,
        "南西のクレーターにいる": 19,
        "南東の大陸の凍りついた城にいる": 20,
        "南東の大陸の首斬りの洞窟にいる": 21,
        "南東の大陸の吸血鬼の城にいる": 22,
        "最後の大陸の塔にいる": 23
    };
    return hintMap[hint] || "unknown";
}

    