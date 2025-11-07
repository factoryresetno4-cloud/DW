/*:
 * @target MZ
 * @plugindesc スキル使用時にモンスターやアクターを召喚するプラグイン（味方・敵対応、分身対応）
 * @author あなた
 * 
 * @help
 * スキルのメモ欄に以下のように記述：
 * <SummonEnemy:3>   # 敵キャラID3を敵側に召喚
 * <SummonActor:5>   # アクターID5の分身を味方側に召喚
 */

(() => {

window.SummonUtils = window.SummonUtils || {};

SummonUtils.findEmptyAllyFrontCell = function () {
  const gridMap = SceneManager._scene?._gridCellMap;
  if (!gridMap) return null;

  const priorityOrder = [2, 1, 0];
  for (const gx of priorityOrder) {
    for (let gy = 0; gy < 3; gy++) {
      const key = `A:${gx},${gy}`;
      const cell = gridMap.get(key);
      if (!cell) continue;
      const occupied = $gameParty.battleMembers().some(a =>
        a._gridX != null && a._gridY != null && a._gridX === gx && a._gridY === gy
      );
      if (!occupied) return { gx, gy };
    }
  }
  return null;
};

SummonUtils.findEmptyEnemyFrontCell = function () {
  const gridMap = SceneManager._scene?._gridCellMap;
  if (!gridMap) return null;

  const priorityOrder = [2, 1, 0];
  for (const gx of priorityOrder) {
    for (let gy = 0; gy < 3; gy++) {
      const key = `E:${gx},${gy}`;
      const cell = gridMap.get(key);
      if (!cell) continue;
      const occupied = $gameTroop.members().some(e =>
        e._gridX != null && e._gridY != null && e._gridX === gx && e._gridY === gy && !e.isDead()
      );
      if (!occupied) return { gx, gy };
    }
  }
  return null;
};

SummonUtils.copyActorWithOffset = function (sourceId, offset = 30) {
  const targetId = sourceId + offset;

  if (!$dataActors[sourceId]) {
    console.error(`元のアクターID ${sourceId} が存在しません`);
    return null;
  }

  if ($dataActors[targetId]) {
    console.warn(`ID ${targetId} は既に使用されています。上書きされます`);
  }

  const sourceData = $dataActors[sourceId];
  const copiedData = JsonEx.makeDeepCopy(sourceData);
  copiedData.id = targetId;

  $dataActors[targetId] = copiedData;

  return targetId;
};

SummonUtils.createActorClone = function (sourceId, gx, gy) {
  const cloneId = SummonUtils.copyActorWithOffset(sourceId);
  if (!cloneId) return null;

  const clone = new Game_Actor(cloneId);
  const source = $gameActors.actor(sourceId);

  clone.changeLevel(source.level, false);
  clone.setHp(source.hp);
  clone.setMp(source.mp);
  clone.setTp(source.tp);

  source.skills().forEach(skill => clone.learnSkill(skill.id));
  source.states().forEach(state => clone.addState(state.id));

  clone._equips = source._equips.map(eq => {
    try {
      if (eq && eq.isEquipItem() && eq.object()) {
        return new Game_Item(eq.object());
      }
    } catch (e) {
      console.warn("[装備コピー失敗]", eq, e);
    }
    return new Game_Item();
  });

  clone._isSummoned = true;
  clone.originalActorId = sourceId;
  clone._gridX = gx;
  clone._gridY = gy;

  return clone;
};


// サモン用のラッパー関数に変更
Scene_CustomBattle.prototype.applySkillToTargetWithSummon = function(centerTarget, gx, gy) {
  const skill = this._selectedSkill;
  const summonActorMatch = (skill.note || "").match(/<SummonActor\s*:\s*(\d+)>/i);
  if (!summonActorMatch) return;

  const originalActorId = Number(summonActorMatch[1]);
  const cell = SummonUtils.findEmptyAllyFrontCell();
  if (!cell) return;

  this._summonedAllies = this._summonedAllies || [];
  const already = this._summonedAllies.some(a => a.originalActorId === originalActorId);
  if (already) {
    this.addLog?.(`${$gameActors.actor(originalActorId).name()} はすでに召喚済みです`);
    return;
  }

  const clone = SummonUtils.createActorClone(originalActorId, cell.gx, cell.gy);
  if (!clone) return;

  $gameActors._data[clone.actorId()] = clone;
  this._summonedAllies.push(clone);

  // スプライト描画など（元のコードからそのまま）
  const bmp = ImageManager.loadSvActor(clone.battlerName());
  bmp.addLoadListener(() => {
    const sprite = new Sprite(bmp);
    const fw = bmp.width / 9;
    const fh = bmp.height / 6;
    sprite.setFrame(0, 0, fw, fh);
    sprite.anchor.set(0.5, 0.5);

    const sprX = 480 + cell.gx * 96 + 48;
    const sprY = 96 + cell.gy * 96 + 48;
    sprite.x = sprX;
    sprite.y = sprY;

    const wrapper = new Sprite();
    wrapper.addChild(sprite);
    SceneManager._scene.addChild(wrapper);

    const hpmp = new Sprite_HpMpDisplay(clone);
    hpmp.x = sprX - 40;
    hpmp.y = sprY + 4;
    SceneManager._scene.addChild(hpmp);

    const stateIcon = new Sprite_State(clone);
    stateIcon.x = sprX;
    stateIcon.y = sprY - 20;
    wrapper.addChild(stateIcon);

    const tpb = new Sprite_TpbGauge(clone, SceneManager._scene._gauge);
    tpb.x = sprX - 32;
    tpb.y = sprY + 36;
    SceneManager._scene.addChild(tpb);

    SceneManager._scene._sprites.push({ battler: clone, sprite });
    SceneManager._scene._effectWrapperMap.set(clone, wrapper);

    SceneManager._scene._hpMpSprites = SceneManager._scene._hpMpSprites || new Map();
    SceneManager._scene._tpbSprites = SceneManager._scene._tpbSprites || new Map();
    SceneManager._scene._hpMpSprites.set(clone, hpmp);
    SceneManager._scene._tpbSprites.set(clone, tpb);
  });

  this.addLog?.(`${skill.name} により仲間 ${clone.name()} が召喚された！`);
};


const _Game_Actor_die = Game_Actor.prototype.die;
Game_Actor.prototype.die = function () {
  _Game_Actor_die.call(this);

  if (this._isSummoned && SceneManager._scene?._summonedAllies) {
    const list = SceneManager._scene._summonedAllies;
    const idx = list.findIndex(a => a.actorId() === this.actorId());
    if (idx >= 0) {
      list.splice(idx, 1);
    }

    // ⛳ 追加部分：ビジュアル全部非表示
    const wrapper = SceneManager._scene._effectWrapperMap?.get(this);
    if (wrapper) wrapper.visible = false;

    const hpmp = SceneManager._scene._hpMpSprites?.get(this);
    if (hpmp) hpmp.visible = false;

    const tpb = SceneManager._scene._tpbSprites?.get(this);
    if (tpb) tpb.visible = false;
  }
};



const _Game_Player_moveStraight = Game_Player.prototype.moveStraight;
Game_Player.prototype.moveStraight = function(d) {
  _Game_Player_moveStraight.call(this, d);

  // 歩いた瞬間だけ召喚を全消去
  const scene = SceneManager._scene;
  if (scene && scene._summonedAllies) {
    scene._summonedAllies = [];
  }

  // 念のため過去互換でパーティからも削除
  $gameParty._actors = $gameParty._actors.filter(id => {
    const actor = $gameActors.actor(id);
    return !actor || !actor._isSummoned;
  });
};


})();
