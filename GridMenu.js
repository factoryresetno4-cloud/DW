/*:
 * @target MZ
 * @plugindesc 3x3グリッド上でアクターを配置する隊列フォーメーションシステム（グリッド表示・配置同期版）を作成します。
 * @author あなた
 *
 * @help FormationBattleGrid.js
 */

(() => {
    // --- 隊列編成メニューに関するコード ---
    const _Window_MenuCommand_addOriginalCommands = Window_MenuCommand.prototype.addOriginalCommands;
    Window_MenuCommand.prototype.addOriginalCommands = function() {
        _Window_MenuCommand_addOriginalCommands.call(this);
        this.addCommand("隊列編成", "formationGrid", true);
    };

    const _Scene_Menu_createCommandWindow = Scene_Menu.prototype.createCommandWindow;
    Scene_Menu.prototype.createCommandWindow = function() {
        _Scene_Menu_createCommandWindow.call(this);
        this._commandWindow.setHandler("formationGrid", this.commandFormationGrid.bind(this));
    };

    Scene_Menu.prototype.commandFormationGrid = function() {
        SceneManager.push(Scene_FormationGrid);
    };

    const _updateHelp = Window_SkillList.prototype.updateHelp;

    
Window_SkillList.prototype.updateHelp = function() {
    const item = this.item();
    const desc = item?.description || ""; // ← ここがポイント
    this.setHelpWindowItem({ description: desc });
};

// 空きマスを探す関数
function findEmptyAllyCell(occupied) {
    for (let gx = 0; gx < 3; gx++) {
        for (let gy = 0; gy < 3; gy++) {
            if (!occupied.has(`${gx},${gy}`)) {
                return { gx, gy };
            }
        }
    }
    return { gx: 0, gy: 0 };
}
 

    // --- 隊列編成シーン ---
    class Scene_FormationGrid extends Scene_MenuBase {
        create() {
            super.create();
            this._leftWidth = Graphics.width - 240; // 240pxを右メニューに確保
            this._gridOffsetX = 80; // 左マージン調整
            this._gridOffsetY = 170;
            this.createGrid();
            this.createStatusPanels();
            this.createMenuCommands();
            
            if (this._cancelButton) {
                this._cancelButton.setClickHandler(() => {
                    SoundManager.playCancel();
                    SceneManager.goto(Scene_Map);
                });
            }
        }

        createGrid() {
            this._actorSprites = [];
            this._originalPositions = new Map();
            this._gridBackground = new Sprite(new Bitmap(this._leftWidth, Graphics.height));
            this.addChild(this._gridBackground);
            this.drawGrid();

            const occupied = new Set();

            $gameParty.members().forEach((actor, i) => {
                let gx = actor._gridX;
                let gy = actor._gridY;

                // まだ未配置 or 既に占有済みなら新しい位置を探す
                if (gx == null || gy == null || occupied.has(`${gx},${gy}`)) {
                    const pos = findEmptyAllyCell(occupied);
                    gx = pos.gx;
                    gy = pos.gy;
                    actor._gridX = gx;
                    actor._gridY = gy;
                }

                occupied.add(`${gx},${gy}`);

                const bitmap = ImageManager.loadSvActor(actor.battlerName());
                const sprite = new Sprite(bitmap);

                bitmap.addLoadListener(() => {
                    const frameWidth = bitmap.width / 9;
                    const frameHeight = bitmap.height / 6;
                    sprite.setFrame(0, 0, frameWidth, frameHeight);
                });

                sprite.anchor.set(0.5, 0.5);
                sprite.x = this._gridOffsetX + 48 + (gx + 1) * 96;
                sprite.y = this._gridOffsetY + 48 + gy * 96;

                this._originalPositions.set(actor.actorId(), [sprite.x, sprite.y]);
                sprite.actor = actor;
                this._actorSprites.push(sprite);
                this.addChild(sprite);
            });

            this._draggingSprite = null;
        }


        drawGrid() {
            const bmp = this._gridBackground.bitmap;
            
            bmp.paintOpacity = 64;
            const ctx = bmp.context;
            ctx.strokeStyle = "white";
            ctx.lineWidth = 2;
            ctx.beginPath();
            for (let i = 0; i <= 3; i++) {
                ctx.moveTo(96 * i + 96 + this._gridOffsetX, this._gridOffsetY);
                ctx.lineTo(96 * i + 96 + this._gridOffsetX, this._gridOffsetY+288);
                ctx.moveTo(96 + this._gridOffsetX, 96 * i + this._gridOffsetY);
                ctx.lineTo(384 + this._gridOffsetX, 96 * i + this._gridOffsetY);
            }
            ctx.strokeRect(96 + this._gridOffsetX, this._gridOffsetY, 288, 288);
            ctx.stroke();
        }

        createStatusPanels() {
            this._statusPanels = [];
        
            const panelPositions = [
                { x: this._gridOffsetX, y: this._gridOffsetY - 100 },
                { x: this._gridOffsetX + 260, y: this._gridOffsetY - 100 },
                { x: this._gridOffsetX, y: this._gridOffsetY + 96 * 3 + 30 },
                { x: this._gridOffsetX + 260, y: this._gridOffsetY + 96 * 3 + 30 },
            ];
        
            const actors = $gameParty.members();
            for (let i = 0; i < 4; i++) {
                const actor = actors[i];
                if (!actor) continue;
        
                const sprite = new Sprite(new Bitmap(240, 84)); // ← 高さ+20
                sprite.x = panelPositions[i].x;
                sprite.y = panelPositions[i].y;
        
                const bmp = sprite.bitmap;
                bmp.fillRect(0, 0, 240, 84, "rgba(0, 0, 0, 0.6)");
                bmp.textColor = "white";
                bmp.drawText(actor.name(), 4, 0, 140, 24, "left");
                bmp.drawText("Lv" + actor.level, 180, 0, 56, 24, "right");
        
                // HPゲージ
                const hpRate = actor.hp / actor.mhp;
                bmp.fillRect(4, 32, 232, 6, "gray");
                bmp.fillRect(4, 32, Math.floor(232 * hpRate), 6, "red");
                bmp.drawText(`${actor.hp} / ${actor.mhp}`, 4, 38, 232, 20, "left");
        
                // MPゲージ
                const mpRate = actor.mp / actor.mmp;
                bmp.fillRect(4, 60, 232, 6, "gray");
                bmp.fillRect(4, 60, Math.floor(232 * mpRate), 6, "blue");
                bmp.drawText(`${actor.mp} / ${actor.mmp}`, 4, 66, 232, 20, "left");
        
                this.addChild(sprite);
                this._statusPanels.push(sprite);
            }
        }

        refreshStatusPanels() {
            this._statusPanels?.forEach(sprite => {
                if (typeof sprite.bitmap !== "undefined") {
                    sprite.bitmap.clear();
                    const actor = $gameParty.members()[this._statusPanels.indexOf(sprite)];
                    if (!actor) return;

                    const bmp = sprite.bitmap;
                    bmp.fillRect(0, 0, 240, 84, "rgba(0, 0, 0, 0.6)");
                    bmp.textColor = "white";
                    bmp.drawText(actor.name(), 4, 0, 140, 24, "left");
                    bmp.drawText("Lv" + actor.level, 180, 0, 56, 24, "right");

                    const hpRate = actor.hp / actor.mhp;
                    bmp.fillRect(4, 32, 232, 6, "gray");
                    bmp.fillRect(4, 32, Math.floor(232 * hpRate), 6, "red");
                    bmp.drawText(`${actor.hp} / ${actor.mhp}`, 4, 38, 232, 20, "left");

                    const mpRate = actor.mp / actor.mmp;
                    bmp.fillRect(4, 60, 232, 6, "gray");
                    bmp.fillRect(4, 60, Math.floor(232 * mpRate), 6, "blue");
                    bmp.drawText(`${actor.mp} / ${actor.mmp}`, 4, 66, 232, 20, "left");
                }
            });
        }

        
        createMenuCommands() {
            const buttonLabels = [
                { label: getLangText("equip"), scene: Scene_Equip },
                { label: getLangText("skill"), scene: Scene_AllActorSkills },
                { label: getLangText("item"), scene: Window_CustomItem },
                { label: getLangText("status"), scene: Scene_Status },
                { label: getLangText("fast_travel"), scene: Scene_FastTravel },
                { label: getLangText("options"), scene: Scene_Options },
                { label: getLangText("save"), scene: Scene_Save },
                { label: getLangText("close_menu"), scene: null }
            ];

            const startX = Graphics.width - 200;
            const startY = 100;
            const spacingY = 64;
            buttonLabels.forEach((info, index) => {
                const sprite = new Sprite(new Bitmap(180, 48));
                sprite.x = startX;
                sprite.y = startY + index * spacingY;
                sprite.bitmap.fillRect(0, 0, 180, 48, "rgba(0,0,0,0.5)");
                sprite.bitmap.drawText(info.label, 0, 0, 180, 48, "center");

                sprite.update = function() {
                    Sprite.prototype.update.call(this);
                    if (TouchInput.isTriggered() && this.isTouching()) {
                        if (info.label === getLangText("item")) {
                            const rect = new PIXI.Rectangle(160, 160, 400, 300);
                            const win = new Window_CustomItem(rect);
                            SceneManager._scene.addChild(win);

                            win.setHandler("ok", () => {
                                const item = win.item();
                                if (!item || !$gameParty.canUse(item)) {
                                    SoundManager.playBuzzer();
                                    return;
                                }

                                let targets = [];

                                // スコープに応じて対象選出
                                switch (item.scope) {
                                    case 9: // 戦闘不能者単体
                                    case 10: // 戦闘不能者全体（未対応）
                                        targets = $gameParty.battleMembers().filter(a => a.isDead());
                                        break;
                                    case 7: // 味方単体
                                    case 8: // 味方全体（未対応）
                                    default:
                                        targets = $gameParty.battleMembers().filter(a => a.isAlive());
                                        break;
                                }

                                if (targets.length === 0) {
                                    SoundManager.playBuzzer();
                                    return;
                                }

                                const rect = new Rectangle(160, 160, 360, 200);
                                const targetWin = new Window_TargetSelect(rect, targets);


                                targetWin.setHandler("ok", () => {
                                    const target = targetWin.item();
                                    if (target) {
                                        $gameParty.consumeItem(item);

                                        const actor = $gameParty.leader(); // 使用者（仮）
                                        const action = new Game_Action(actor);
                                        action.setItemObject(item);
                                        action.apply(target);
                                        target.startDamagePopup?.();
                                        actor.useItem(item); // ← コスト消費
                                        SoundManager.playUseItem?.(); // ← 効果音（あれば）
                                        // 使用後の処理（targetは対象アクター）
                                        SceneManager._scene.refreshStatusPanels?.();



                                    }

                                    targetWin.deactivate();
                                    targetWin.hide();
                                    SceneManager._scene.removeChild(targetWin);
                                });


                                targetWin.setHandler("cancel", () => {
                                    targetWin.deactivate();
                                    targetWin.hide();
                                    SceneManager._scene.removeChild(targetWin);
                                });

                                SceneManager._scene.addChild(targetWin);
                            });


                            win.setHandler("cancel", () => {
                                win.hide();
                                win.deactivate();
                            });
                        } else if (info.scene) {
                            SceneManager.push(info.scene);
                        } else {
                            SceneManager.goto(Scene_Map);
                        }
                    }
                };


                sprite.isTouching = function() {
                    const x = TouchInput.x;
                    const y = TouchInput.y;
                    const left = this.x - this.anchor.x * this.width;
                    const top = this.y - this.anchor.y * this.height;
                    return x >= left && x < left + this.width && y >= top && y < top + this.height;
                };

                this.addChild(sprite);
            });
        }

        update() {
            super.update();
            this.updateDrag();
        }

        updateDrag() {
            if (TouchInput.isTriggered()) {
                const x = TouchInput.x;
                const y = TouchInput.y;
                this._draggingSprite = this._actorSprites.find(s => s.isTouching(x, y)) || null;
            } else if (TouchInput.isPressed() && this._draggingSprite) {
                this._draggingSprite.x = TouchInput.x;
                this._draggingSprite.y = TouchInput.y;
            } else if (TouchInput.isReleased() && this._draggingSprite) {
                this.snapToGrid(this._draggingSprite);
                this._draggingSprite = null;
            }
        }

        snapToGrid(sprite) {
    const centerX = sprite.x;
    const centerY = sprite.y;
    const gridX = Math.max(0, Math.min(2, Math.floor((centerX - (this._gridOffsetX + 48)) / 96 - 0.5)));
    const gridY = Math.max(0, Math.min(2, Math.round((centerY - (this._gridOffsetY + 48)) / 96)));

    const occupied = this._actorSprites.some(s =>
        s !== sprite &&
        s.actor._gridX === gridX &&
        s.actor._gridY === gridY
    );

    if (occupied) {
        const [ox, oy] = this._originalPositions.get(sprite.actor.actorId());
        sprite.x = ox;
        sprite.y = oy;
    } else {
        sprite.x = this._gridOffsetX + 48 + (gridX + 1) * 96;
        sprite.y = this._gridOffsetY + 48 + gridY * 96;
        sprite.actor._gridX = gridX;
        sprite.actor._gridY = gridY;
        this._originalPositions.set(sprite.actor.actorId(), [sprite.x, sprite.y]);
    }
}
        

        onOk() {
            this._actorSprites.forEach(sprite => {
                sprite.actor._gridX = Math.floor((sprite.x - 48) / 96);
                sprite.actor._gridY = Math.floor((sprite.y - 96) / 96);
            });
            assignPartyGridPositions();
            SoundManager.playOk();
            SceneManager.pop();
        }

        onCancel() {
            this._actorSprites.forEach(sprite => {
                const [ox, oy] = this._originalPositions.get(sprite.actor.actorId());
                sprite.x = ox+48;
                sprite.y = oy;
            });
            SoundManager.playCancel();
            SceneManager.pop();
        }
    }

    

    // グローバル登録
    window.Scene_FormationGrid = Scene_FormationGrid;
    Sprite.prototype.isTouching = function(x, y) {
        const width = this.width;
        const height = this.height;
        const left = this.x - width * this.anchor.x;
        const top = this.y - height * this.anchor.y;
        return x >= left && x < left + width && y >= top && y < top + height;
    };

    // メニュー起動で隊列編成画面を即開く
const _Scene_Menu_start = Scene_Menu.prototype.start;
Scene_Menu.prototype.start = function() {
    _Scene_Menu_start.call(this);
    SceneManager.push(Scene_FormationGrid);
};


// ステータス画面にサイドビュー画像を表示
const _Window_Status_drawBlock1 = Window_Status.prototype.drawBlock1;
Window_Status.prototype.drawBlock1 = function(y) {
    const actor = this._actor;
    const bitmap = ImageManager.loadSvActor(actor.battlerName());
    const frameWidth = bitmap.width / 9;
    const frameHeight = bitmap.height / 6;
    const sx = 0;
    const sy = 0;
    const dx = 200;
    const dy = y + 20;

    bitmap.addLoadListener(() => {
        this.contents.clearRect(dx, dy, frameWidth, frameHeight);
        this.contents.blt(bitmap, sx, sy, frameWidth, frameHeight, dx, dy);
    });

    this.drawActorName(actor, 6, y);
    this.drawActorLevel(actor, 6, y + this.lineHeight());
    this.drawActorIcons(actor, 6, y + this.lineHeight() * 2);
};



// ▼ カテゴリを見ず、すべての習得スキルを対象に
Window_SkillList.prototype.makeItemList = function() {
    const actor = this._actor;
    if (!actor) {
        this._data = [];
        return;
    }

    const learnings = actor.currentClass().learnings;
    const skillMap = new Map();

    for (const learning of learnings) {
        const skill = $dataSkills[learning.skillId];
        if (skill) {
            skillMap.set(skill.id, {
                skill,
                learned: actor.hasSkill(skill.id),
                level: learning.level
            });
        }
    }

    this._data = Array.from(skillMap.values()).sort((a, b) => a.level - b.level);
};


Window_SkillList.prototype.drawItem = function(index) {
    const data = this._data[index];
    if (!data) return;

    const rect = this.itemRect(index);
    const name = window.localizedSkillName(data.skill);
    const suffix = data.learned ? "" : `（Lv${data.level}）`;

    this.changePaintOpacity(data.learned);
    this.drawItemName(data.skill, rect.x, rect.y, rect.width);
    if (!data.learned) {
        this.contents.fontSize = 18;
        this.drawText(suffix, rect.x + 156, rect.y, rect.width - 156, "left");
    }
    this.changePaintOpacity(true);
};
Window_SkillList.prototype.isTouchedInsideFrame = function() {
    const inside = this.visible && this.openness > 0 && this.isOpen() &&
           this.innerRect.contains(TouchInput.x - this.x, TouchInput.y - this.y);
    //console.log(`[isTouchedInsideFrame] actor: ${this._actor?.name()} => ${inside}`);
    return inside;
};


Scene_Map.prototype.callMenu = function() {
    SceneManager.push(Scene_FormationGrid);
};

Window_Status.prototype.drawBlock1 = function(y) {
    _Window_Status_drawBlock1.call(this, y);
    this._customNameDrawn = false;
    this._customNameY = y;
};

const _Window_Status_refresh = Window_Status.prototype.refresh;
Window_Status.prototype.refresh = function() {
    _Window_Status_refresh.call(this);
    this.drawCustomName(); // ←ここであとから描く！
};

Window_Status.prototype.drawCustomName = function() {
    if (this._customNameDrawn) return;
    const actor = this._actor;
    if (!actor) return;

    const name = actor.name();
    const className = actor.currentClass().name;
    const nameX = 6;
    const nameY = this._customNameY - this.lineHeight();

    this.resetFontSettings();
    this.drawText(`${name}（${className}）`, nameX, nameY, 240, 'left');
    this._customNameDrawn = true;
};

//ここから下がスキル画面

Window_SkillList.prototype.maxCols = function() {
    return 1;
};


class Scene_AllActorSkills extends Scene_MenuBase {
    create() {
        super.create();
        this.createHelpWindow();
        this.createAllSkillWindows();
                if (this._cancelButton) {
            this._cancelButton.setClickHandler(() => {
                SoundManager.playCancel();
                SceneManager.pop();
            });
        }
    }

createHelpWindow() {
    const helpHeight = 100; // 高さは調整してね
    const rect = new Rectangle(0, Graphics.boxHeight - helpHeight, Graphics.boxWidth, helpHeight);
    this._helpWindow = new Window_Help(rect);
    this.addWindow(this._helpWindow);
}




createAllSkillWindows() {
    this.createTargetWindow();
    class Window_ActorHeader extends Window_Base {
    constructor(rect, actor) {
        super(rect);
        this._actor = actor;
        this.refresh();
    }

refresh() {
    this.contents.clear();

    const bitmap = ImageManager.loadFace(this._actor.faceName());
    const index = this._actor.faceIndex();

    if (!bitmap.isReady()) {
        bitmap.addLoadListener(() => {
            setTimeout(() => this.refresh(), 0); // ← 顔が準備できたら再描画！
        });
        return; // 描画は待つ
    }

    // 顔の描画
    const faceX = 10;
    const faceY = 0;
    this.drawFace(this._actor.faceName(), this._actor.faceIndex(), faceX, faceY);

    // 名前の描画
    const nameX = Window_Base._faceWidth + 8;
    const nameY = 16;
    const nameWidth = this.width - nameX - this.padding * 2;
    this.drawText(this._actor.name(), nameX, nameY, nameWidth, "left");
}

}

    const actors = $gameParty.members();
    const widthPer = Graphics.boxWidth / actors.length;
    const height = Graphics.boxHeight;
    this._skillWindows = [];
    

    for (let i = 0; i < actors.length; i++) {
        const actor = actors[i];
        const x = i * widthPer;
        const headerHeight = 144; // 顔がちゃんと入る高さ
        const headerRect = new Rectangle(x, 0, widthPer, headerHeight);
        const headerWindow = new Window_ActorHeader(headerRect, actor);
        this.addWindow(headerWindow);
        
        // スキルウィンドウの y を headerHeight 分下げる
        const skillRect = new Rectangle(x, headerHeight, widthPer, height - headerHeight);

// 顔ラベルSpriteの作成
const labelSprite = new Sprite(new Bitmap(widthPer, 200));
labelSprite.x = x;
labelSprite.y = 0;
this.addChild(labelSprite);

// 名前など先に描画
const bmp = labelSprite.bitmap;
bmp.fontSize = 20;
bmp.textColor = "white";
bmp.drawText(actor.name(), 64, 0, widthPer - 64, 64, "left");

// 顔画像の非同期読み込み → 完了後に描画
const faceBitmap = ImageManager.loadFace(actor.faceName());
const fw = Window_Base._faceWidth;
const fh = Window_Base._faceHeight;
const sx = fw * actor.faceIndex();
const sy = 0;

const drawFace = () => {
    bmp.blt(faceBitmap, sx, sy, fw, fh, 0, 0);
};

if (faceBitmap.isReady()) {
    setTimeout(() => {
        drawFace();
    }, 50); // ← ここでちょっと遅らせて確実に描く
} else {
    faceBitmap.addLoadListener(() => {
        setTimeout(() => {
            drawFace();
        }, 50);
    });
}


labelSprite.x = x;
labelSprite.y = 0;
this.addChild(labelSprite); // 後に追加して最前面に


        // === スキルウィンドウ ===
    const rect = new Rectangle(x, 145, widthPer, height - 252); // ← これが必要
    const window = new Window_SkillList(rect);

    window._actor = actor;
    window.setHelpWindow(this._helpWindow);
    window.refresh();
    window.deactivate(); // 最初は全ウィンドウ非アクティブ
    window.deselect();   // ハイライト非表示にする

    window.setHandler("ok", this.onSkillOk.bind(this, actor, window));
    window.setHandler("cancel", () => window.deselect());

    this.addWindow(window);
    this._skillWindows.push(window);
console.log("[onSkillOk] 対象選択ウィンドウをアクティブにします");

if (this._targetWindow) {
    console.log("this._targetWindow.active:", this._targetWindow.active);
    console.log("this._targetWindow.visible:", this._targetWindow.visible);
} else {
    console.warn("⚠️ _targetWindow がまだ定義されていません");
}

}

// 最初の1人だけアクティブ＋選択状態にする
this._skillWindows[0].activate();
this._skillWindows[0].select(0);
this._activeSkillWindowIndex = 0;
}

onSkillOk(actor, window) {

const skillData = window.item();
const skill = skillData.skill;
if (!skillData || !skillData.skill) {
    console.warn("❌ skillDataが不正です", skillData);
    SoundManager.playBuzzer();
    this._skillWindows.forEach(w => w.deactivate());
    window.activate();
    return;
}
    // 判定ログ出力
    console.log("=== 🎯 スキル使用チェック ===");
    console.log("アクター名:", actor.name());
    console.log("スキル名:", skill.name);
    console.log("習得済み？:", actor.hasSkill(skill.id));
    console.log("MP:", actor.mp, "/ 必要:", skill.mpCost);
    console.log("TP:", actor.tp, "/ 必要:", skill.tpCost);
    console.log("使用可能シーン:", skill.occasion); // 0:常時, 1:戦闘, 2:メニュー, 3:不可
    console.log("使える？canUse:", actor.canUse(skill));

    // 固定して保持
    this._selectedActor = actor;
    this._selectedSkill = skill;
    this._lastSkillWindow = window;

if (!this._targetWindow) {
    this.createTargetWindow();
}
//this._targetWindow.setActor(actor); // ← ★これ追加！！
this._targetWindow.select(0);
this._targetWindow.show();
this._targetWindow.activate();
    this._skillWindows.forEach(w => w.deactivate());

}


}
Scene_AllActorSkills.prototype.createTargetWindow = function() {
    if (this._targetWindow) return;

    // まずはインスタンス化！
    const rect = new Rectangle(0, 0, 808, 100);
    this._targetWindow = new Window_TargetDisplay(rect);

    // 配置を手動で調整
    this._targetWindow.x = 0;
    this._targetWindow.y = 515;

    this._targetWindow.zIndex = 10;
    const cols = 4;


    // ハンドラ登録
    this._targetWindow.setHandler("ok", this.onTargetOk.bind(this));
    this._targetWindow.setHandler("cancel", this.onTargetCancel.bind(this));

    this._targetWindow.hide();
    this._targetWindow.deactivate();
    this.addWindow(this._targetWindow);
};


class Window_TargetDisplay extends Window_Selectable {
constructor(rect) {
    super(rect);
    this._data = $gameParty.members();
    this._sprites = [];
    this.refresh();
    this.select(0);
}

    maxCols() {
        return 4; // 横に4人並べる
    }

    maxItems() {
        return this._data.length;
    }

    itemRect(index) {
        const itemWidth = this.innerWidth / this.maxCols();
        const itemHeight = this.lineHeight() * 3;
        const x = this.itemPadding() + itemWidth * index;
        const y = this.itemPadding();
        return new Rectangle(x, y, itemWidth - this.itemPadding() * 2, itemHeight);
    }

refresh() {
    this.contents.clear();

    // 👇 古いスプライトを全部削除！
    this._sprites.forEach(s => this.removeChild(s));
    this._sprites = [];

    for (let i = 0; i < this.maxItems(); i++) {
        this.drawItem(i);
    }
}

drawItem(index) {
    const actor = this._data[index];
    if (!actor) return;

    const rect = this.itemRect(index);
    const sprite = new Sprite(new Bitmap(rect.width, rect.height));
    sprite.x = rect.x;
    sprite.y = rect.y;

    const bmp = sprite.bitmap;
    const w = rect.width;
    let y = 0;

    bmp.fontSize = 20;
    bmp.textColor = "white";
    bmp.drawText(actor.name(), 0, y, w, 24, "center");
    y += 24;

    const hpRate = actor.hp / actor.mhp;
    const mpRate = actor.mp / actor.mmp;

    // HPバー
    bmp.fillRect(0, y, w, 6, "gray");
    bmp.fillRect(0, y, w * hpRate, 6, "red");
    y += 8;
    bmp.drawText(`${actor.hp} / ${actor.mhp}`, 0, y, w, 20, "center");
    y += 20;

    // MPバー
    bmp.fillRect(0, y, w, 6, "gray");
    bmp.fillRect(0, y, w * mpRate, 6, "blue");
    y += 8;
    bmp.drawText(`${actor.mp} / ${actor.mmp}`, 0, y, w, 20, "center");

    this.addChild(sprite); // ← これ重要！
    this._sprites.push(sprite);
}



    drawGauge(x, y, width, rate, color1, color2) {
        const fillW = Math.floor(width * rate);
        const height = 6;
        const yOffset = y + this.lineHeight() - height - 2;
        this.contents.fillRect(x, yOffset, width, height, color2);
        this.contents.fillRect(x, yOffset, fillW, height, color1);
    }

    drawGaugeText(text, x, y, width) {
        this.contents.fontSize = 16;
        this.contents.textColor = "#ffffff";
        this.contents.drawText(text, x, y, width, "center");
    }

    actor() {
        return this._data[this._index];
    }

    select(index) {
        this._index = index;
        super.select(index); // ハイライトのため
    }
}



Scene_AllActorSkills.prototype.onTargetOk = function() {
    const actor = this._selectedActor;
    const skill = this._selectedSkill;
    const target = this._targetWindow.actor();


console.log("=== 🔍 Skill Usage Check ===");
console.log("actor.canUse:", actor.canUse(skill));
console.log("MP:", actor.mp, "MP Cost:", skill.mpCost);
console.log("TP:", actor.tp, "TP Cost:", skill.tpCost);
console.log("Occasion:", skill.occasion);
console.log("Has Skill:", actor.hasSkill(skill.id));


    if (!skill || !actor || !target || !actor.canUse(skill)) {
        console.warn("❌ スキル適用失敗: skill/actor/target のいずれかが無効です");
        SoundManager.playBuzzer();
        this._targetWindow.activate();
        return;
    }

const action = new Game_Action(actor, true);
action.setSkill(skill.id);
action.apply(target);
target.startDamagePopup?.();
actor.useItem(skill);

SoundManager.playUseSkill();

// ステータス表示など更新
this._targetWindow?.refresh();

// スキルのMPが足りるなら、再び対象選択ウィンドウへ
if (actor.canUse(skill)) {
    this._targetWindow.select(0); // 最初の対象を再選択状態に
    this._targetWindow.activate();
} else {
    // MP切れたらスキルウィンドウに戻す
    this._targetWindow.hide();
    this._targetWindow.deactivate();

    this._lastSkillWindow.refresh();
    this._lastSkillWindow.activate();
}
}

Scene_AllActorSkills.prototype.start = function() {
    Scene_MenuBase.prototype.start.call(this);

    // 遅延描画（再描画）を強制
    this._skillWindows?.forEach(w => w.refresh());
};



Scene_AllActorSkills.prototype.onTargetCancel = function() {
    this._targetWindow.hide();
    this._targetWindow.deactivate();
    this._lastSkillWindow.activate();
};



Scene_AllActorSkills.prototype.update = function() {
    Scene_MenuBase.prototype.update.call(this);
    if (!this._skillWindows) return;
        // 右クリックで戻る
    if (TouchInput.isCancelled()) {
        SoundManager.playCancel();
        SceneManager.pop();
    }

    const currentWindow = this._skillWindows[this._activeSkillWindowIndex];

    if (Input.isTriggered("right") && this._activeSkillWindowIndex < this._skillWindows.length - 1) {
        currentWindow.deselect();
        currentWindow.deactivate();
        this._activeSkillWindowIndex++;
        const nextWindow = this._skillWindows[this._activeSkillWindowIndex];
        this._skillWindows.forEach(w => w.deactivate());
        nextWindow.activate();
        nextWindow.select(0);
    }

    if (Input.isTriggered("left") && this._activeSkillWindowIndex > 0) {
        currentWindow.deselect();
        currentWindow.deactivate();
        this._activeSkillWindowIndex--;
        const prevWindow = this._skillWindows[this._activeSkillWindowIndex];
        this._skillWindows.forEach(w => w.deactivate());
        prevWindow.activate();
        prevWindow.select(0);
    }
    // 🖱️マウス位置でのウィンドウ切り替え
    const mouseX = TouchInput.x;
    const widthPer = Graphics.boxWidth / this._skillWindows.length;
    const hoverIndex = Math.floor(mouseX / widthPer);

    if (
        hoverIndex !== this._activeSkillWindowIndex &&
        hoverIndex >= 0 && hoverIndex < this._skillWindows.length
    ) {
        currentWindow.deselect();
        currentWindow.deactivate();

        const nextWindow = this._skillWindows[hoverIndex];
        this._skillWindows.forEach(w => w.deactivate());
        nextWindow.activate();
        nextWindow.select(0);

        this._activeSkillWindowIndex = hoverIndex;
    }
        // 🟥 キャンセル（Escや戻るボタン）でメインメニューへ戻る
    if (Input.isTriggered("cancel")) {
        SoundManager.playCancel();
        SceneManager.pop();  // メニューに戻る
    }
    if (this._targetWindow?.visible) {
    this._targetWindow.update();


    
}


};

Window_Help.prototype.setSkillHelp = function(nameLine, descLine) {
    this.contents.clear();
    const width = this.contentsWidth();

    this.resetFontSettings();
    this.changeTextColor("#88ccff"); // ← 明るめの水色（HTMLカラーコード）

    this.drawText(nameLine, 0, 0, width, "left");

    this.resetFontSettings(); // 通常色に戻す
    this.drawText(descLine, 0, this.lineHeight(), width, "left");
};

Window_SkillList.prototype.updateHelp = function() {
    const data = this.item();
    if (data && data.skill && this._helpWindow.setSkillHelp) {
        const name = window.localizedSkillName(data.skill);
        const desc = window.localizedSkillDescription(data.skill);
        const nameLine = `${name}（Lv${data.level}）`;
        const descLine = desc || "";
        this._helpWindow.setSkillHelp(nameLine, descLine);
    }
};


const _processOk = Window_SkillList.prototype.processOk;
Window_SkillList.prototype.processOk = function() {
    console.log("✅ processOk 発火（選択インデックス:", this.index(), ")");

    const actor = this._actor;
    const data = this.item(); // makeItemList で作られた {skill, learned, level}
    const skill = data?.skill;

    if (!actor || !skill) {
        console.warn("❌ actor または skill が無効", actor, skill);
        _processOk.call(this); // 念のためコールは続行
        return;
    }

    console.log("=== 🔍 Skill Usage Check ===");
    console.log("アクター:", actor.name());
    console.log("スキル:", skill.name);
    console.log("canUse:", actor.canUse(skill));
    console.log("MP:", actor.mp, "/", skill.mpCost);
    console.log("TP:", actor.tp, "/", skill.tpCost);
    console.log("Occasion:", skill.occasion);
    console.log("HasSkill:", actor.hasSkill(skill.id));

    _processOk.call(this); // 最後に通常処理続行
};
const _callOkHandler = Window_SkillList.prototype.callOkHandler;
Window_SkillList.prototype.callOkHandler = function() {
    console.log("📥 callOkHandler 起動！（OKハンドラ実行直前）");
    _callOkHandler.call(this);
};
Window_SkillList.prototype.isCurrentItemEnabled = function() {
    const data = this.item();
    const skill = data?.skill;
    return data?.learned && skill?.note?.includes("<SkillMenu>");
};

Window_MenuActor.prototype.maxCols = function() {
    return 4; // ← たとえば4なら4列表示（横に並ぶ）
};

class Scene_FastTravel extends Scene_MenuBase {
    create() {
        super.create();

this._destinations = [
    { name: getLangText("dest_glen"), mapId: 1, x: 9, y: 4, switchId: 21 },
    { name: getLangText("dest_hillTown"), mapId: 1, x: 15, y: 10, switchId: 22 },
    { name: getLangText("dest_seasideRuins"), mapId: 1, x: 29, y: 12, switchId: 23 },
    { name: getLangText("dest_piratePort"), mapId: 1, x: 32, y: 23, switchId: 24 },
    { name: getLangText("dest_waterDebris"), mapId: 1, x: 64, y: 19, switchId: 25 },
    { name: getLangText("dest_fallenLighthouse"), mapId: 1, x: 87, y: 20, switchId: 26 },
    { name: getLangText("dest_demonCity"), mapId: 1, x: 121, y: 7, switchId: 27 },
    { name: getLangText("dest_lizardHouse"), mapId: 1, x: 30, y: 45, switchId: 28 },
    { name: getLangText("dest_brokenVillage"), mapId: 1, x: 30, y: 68, switchId: 29 },
    { name: getLangText("dest_frozenRuins"), mapId: 1, x: 102, y: 110, switchId: 30 },
    { name: getLangText("dest_vampireHouse"), mapId: 1, x: 145, y: 109, switchId: 31 },
    { name: getLangText("dest_meteorHouse"), mapId: 1, x: 139, y: 73, switchId: 32 },
    { name: getLangText("dest_willedLand"), mapId: 1, x: 138, y: 40, switchId: 33 },
    { name: getLangText("dest_violatedVillage"), mapId: 1, x: 84, y: 51, switchId: 34 },
    { name: getLangText("dest_maliceCave"), mapId: 1, x: 101, y: 81, switchId: 35 },
    { name: getLangText("dest_finalLand"), mapId: 1, x: 115, y: 80, switchId: 36 },
];



        const rect = new Rectangle(100, 100, 360, 400);
        this._list = new Window_FastTravelList(rect, this._destinations);
        this._list.setHandler("cancel", () => SceneManager.pop());

        this._destinations.forEach(dest => {
            this._list.setHandler(dest.name, () => {
                if ($gamePlayer.isInVehicle()) {
                $gamePlayer.getOffVehicle(); // 船から降りる
                $gamePlayer.refresh();       // グラフィック更新
                }

                $gamePlayer.reserveTransfer(dest.mapId, dest.x, dest.y, 2, 0);
                SceneManager.goto(Scene_Map);
            });
        });

        this.addWindow(this._list);
    }
}

class Window_FastTravelList extends Window_Command {
    constructor(rect, destinations) {
        super(rect);
        this._destinations = destinations || [];
        this.refresh(); // ← superのあとに呼ぶのが重要！
    }

    makeCommandList() {
        if (!this._destinations) return;
        this._destinations.forEach(dest => {
            const enabled = dest.switchId ? $gameSwitches.value(dest.switchId) : true;
            this.addCommand(dest.name, dest.name, enabled);
        });
    }

}
//アイテム
class Window_CustomItem extends Window_Selectable {
    constructor(rect) {
        super(rect);
        this._items = $gameParty.items().filter(item => item && (item.occasion === 0 || item.occasion === 1));
        this.refresh();
        this.select(0);
        this.activate();
    }

    maxItems() {
        return this._items.length;
    }

    item() {
        return this._items[this.index()];
    }

    isEnabled(item) {
        const isOnlyBattle = item.meta?.OnlyBattle;
        const isBattle = $gameParty.inBattle();
        if (!isBattle && isOnlyBattle) return false;
        return $gameParty.canUse(item);
    }

    drawItem(index) {
        const item = this._items[index];
        const rect = this.itemRect(index);
        const num = $gameParty.numItems(item);
        const enabled = this.isEnabled(item);
        this.changePaintOpacity(enabled);
        this.drawText(`${localizedItemName(item)} x${num}`, rect.x, rect.y, rect.width, "left");
        this.changePaintOpacity(true);
    }

    refresh() {
        this.contents.clear();
        for (let i = 0; i < this.maxItems(); i++) {
            this.drawItem(i);
        }
    }

    isOkEnabled() {
        const item = this.item();
        return item && this.isEnabled(item);
    }

    processOk() {
        if (this.isOkEnabled()) {
            SoundManager.playOk();
            this.callHandler("ok");
        } else {
            SoundManager.playBuzzer();
        }
        this.hide();
        this.deactivate();
    }

    processCancel() {
        SoundManager.playCancel();
        this.hide();
        this.deactivate();
        this.callHandler("cancel");
    }
}
class Window_TargetSelect extends Window_Selectable {
    constructor(rect, targets) {
        super(rect);
        this._targets = targets;
        this.refresh();
        this.select(0);
        this.activate();
    }

    maxItems() {
        return this._targets.length;
    }

    item() {
        return this._targets[this.index()];
    }

    drawItem(index) {
        const actor = this._targets[index];
        const rect = this.itemRect(index);
        this.drawText(actor.name(), rect.x, rect.y, rect.width, "left");
    }

    isOkEnabled() {
        return true;
    }

    processOk() {
        SoundManager.playOk();
        this.callHandler("ok");
    }

    processCancel() {
        SoundManager.playCancel();
        this.callHandler("cancel");
    }
}

function assignPartyGridPositions() {
    const occupied = new Set();

    // すでにグリッドに位置を持ってるアクターを記録
    $gameParty.members().forEach(actor => {
        if (actor._gridX != null && actor._gridY != null) {
            occupied.add(`${actor._gridX},${actor._gridY}`);
        }
    });

    // グリッド 3x3 をY優先で走査
    const available = [];
    for (let gy = 0; gy < 3; gy++) {
        for (let gx = 0; gx < 3; gx++) {
            const key = `${gx},${gy}`;
            if (!occupied.has(key)) {
                available.push({ gx, gy });
            }
        }
    }

    // 空いているグリッドを順に未配置のメンバーに割り当て
    $gameParty.members().forEach(actor => {
        if (actor._gridX == null || actor._gridY == null) {
            const spot = available.shift();
            if (spot) {
                actor._gridX = spot.gx;
                actor._gridY = spot.gy;
                console.log(`[配置] ${actor.name()} を (${spot.gx}, ${spot.gy}) に配置`);
            }
        }
    });
}



})();
