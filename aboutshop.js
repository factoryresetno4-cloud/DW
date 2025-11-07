(() => {
  const _Scene_Shop_createCategoryWindow = Scene_Shop.prototype.createCategoryWindow;
  Scene_Shop.prototype.createCategoryWindow = function () {
    _Scene_Shop_createCategoryWindow.call(this);

    const list = this._categoryWindow._list;
    const idx = list.findIndex(cmd => cmd.symbol === "keyItem");
    if (idx >= 0) {
      list[idx] = { name: "レジェ以外売却", symbol: "sellNonLegend", enabled: true };
    }

    this._categoryWindow.setHandler("sellNonLegend", this.commandSellNonLegend.bind(this));
  };

Scene_Shop.prototype.commandSellNonLegend = function () {
  let totalGold = 0;
  const itemsToSell = [];

  const sellable = (item, container) => {
    if (!item || item.meta?.LegendOnly) return;
    const amount = container.numItems(item);
    const price = Number(item.price || 0);
    if (amount > 0 && price > 0) {
      const gain = Math.floor(price / 2) * amount;
      totalGold += gain;
      itemsToSell.push({ item, amount });
      console.log(`[SELL] ${item.name} x${amount} → +${gain}G`);
    }
  };

  $gameParty.weapons().forEach(item => sellable(item, $gameParty));
  $gameParty.armors().forEach(item => sellable(item, $gameParty));

  itemsToSell.forEach(({ item, amount }) => {
    $gameParty.loseItem(item, amount);
  });

  if (totalGold > 0) {
    $gameParty.gainGold(totalGold);
    this._goldWindow.refresh(); // 🔁 ゴールド表示を即時反映！
    SoundManager.playShop();
  }
 else {
    SoundManager.playBuzzer();
  }

  this._categoryWindow.activate();
};

})();
(() => {
  Scene_Shop.prototype.sellNonLegend = function () {
    let totalGold = 0;
    const itemsToSell = [];

    const sellable = (item, container) => {
      if (!item || item.meta?.LegendOnly) return;
      const amount = container.numItems(item);
      const price = Number(item.price || 0);
      if (amount > 0 && price > 0) {
        const gain = Math.floor(price / 2) * amount;
        totalGold += gain;
        itemsToSell.push({ item, amount });
      }
    };

    $gameParty.weapons().forEach(item => sellable(item, $gameParty));
    $gameParty.armors().forEach(item => sellable(item, $gameParty));

    itemsToSell.forEach(({ item, amount }) => {
      $gameParty.loseItem(item, amount);
    });

    if (totalGold > 0) {
      $gameParty.gainGold(totalGold);
      this._goldWindow.refresh();
      SoundManager.playShop();
      $gameMessage.add(`レジェンド以外の装備を売却（${totalGold}G）`);
    } else {
      SoundManager.playBuzzer();
      $gameMessage.add(`売却可能な装備はありませんでした`);
    }
  };
})();
