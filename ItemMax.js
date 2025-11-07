/*:
 * @target MZ
 * @plugindesc アイテムの所持上限を設定できるようにします（共通または個別対応）
 * @author あなた
 */

(() => {
    const DEFAULT_LIMIT = 10; // ← 共通上限

    // アイテムごとの上限取得
    function getItemMaxCount(item) {
        if (!item || !item.note) return DEFAULT_LIMIT;

        const match = item.note.match(/<Max\s*:\s*(\d+)>/i);
        if (match) return Number(match[1]);

        return DEFAULT_LIMIT;
    }

    // 所持可能最大数を変更
    const _GameParty_maxItems = Game_Party.prototype.maxItems;
    Game_Party.prototype.maxItems = function(item) {
        return getItemMaxCount(item);
    };

    // gainItemで超過しないよう制御
    const _GameParty_gainItem = Game_Party.prototype.gainItem;
    Game_Party.prototype.gainItem = function(item, amount, includeEquip) {
        const current = this.numItems(item);
        const max = this.maxItems(item);
        const newAmount = Math.min(current + amount, max);
        const delta = newAmount - current;
        if (delta !== 0) {
            _GameParty_gainItem.call(this, item, delta, includeEquip);
        }
    };
})();
