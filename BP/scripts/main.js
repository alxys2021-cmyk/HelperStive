import { world, system, ItemStack } from "@minecraft/server";

console.warn("§a[Стив] Скрипт загружен!");

const STEVE_ID = "myaddon:steve_helper";
const WAND_NAME = "§dВолшебная палочка";
const PICKAXE_NAME = "§bВолшебная кирка";

const steveTasks = new Map();
const steveStuck = new Map();
const lastFace = new Map();
const sneakCooldowns = new Map();
const lastClick = new Map();

function stopNavigation(steve) {
  try {
    if (typeof steve.navigateTo === "function") {
      steve.navigateTo(steve.location);
    }
  } catch (e) {}
}

function setAttacking(steve, value) {
  try {
    if (typeof steve.setProperty === "function") {
      steve.setProperty("is_attacking", !!value);
    }
  } catch (e) {}
}

function getTargetBlock(player) {
  try {
    const dim = player.dimension;
    const view = player.getViewDirection();
    const head = typeof player.getHeadLocation === "function"
      ? player.getHeadLocation()
      : { x: player.location.x, y: player.location.y + 1.6, z: player.location.z };

    const px = Math.floor(player.location.x);
    const py = Math.floor(player.location.y);
    const pz = Math.floor(player.location.z);

    try {
      if (typeof dim.getBlockFromRay === "function") {
        const hit = dim.getBlockFromRay(head, view, {
          maxDistance: 20,
          includeLiquidBlocks: false,
          includePassableBlocks: false
        });
        if (hit && hit.block) {
          const b = hit.block;
          if (!(b.y < py && b.x === px && b.z === pz)) return b;
        }
      }
    } catch (e) {}

    for (let i = 0.25; i <= 20; i += 0.25) {
      const x = Math.floor(head.x + view.x * i);
      const y = Math.floor(head.y + view.y * i);
      const z = Math.floor(head.z + view.z * i);
      const b = dim.getBlock({ x, y, z });
      if (!b) continue;
      if (b.typeId === "minecraft:air") continue;
      if (b.typeId === "minecraft:water" || b.typeId === "minecraft:lava") continue;
      if (b.isSolid === false) continue;
      if (y < py && x === px && z === pz) continue;
      return b;
    }
  } catch (e) {}
  return null;
}

function faceTarget(steve, x, z, force = false) {
  const dx = x - steve.location.x;
  const dz = z - steve.location.z;
  if (Math.abs(dx) + Math.abs(dz) < 0.01) return;
  const yaw = Math.atan2(-dx, dz) * 180 / Math.PI;

  try {
    if (typeof steve.setRotation === "function") {
      steve.setRotation({ x: 0, y: yaw });
      return;
    }
  } catch (e) {}

  const now = Date.now();
  if (!force && now - (lastFace.get(steve.id) || 0) < 250) return;
  lastFace.set(steve.id, now);
  try {
    steve.teleport(steve.location, { rotation: { x: 0, y: yaw } });
  } catch (e) {}
}

function giveIfMissing(player, typeId, nameTag, lore) {
  try {
    const inv = player.getComponent("inventory").container;
    for (let i = 0; i < inv.size; i++) {
      const it = inv.getItem(i);
      if (it && it.typeId === typeId && it.nameTag === nameTag) return;
    }
    const item = new ItemStack(typeId, 1);
    item.nameTag = nameTag;
    item.setLore(lore);
    inv.addItem(item);
  } catch (e) {}
}

world.afterEvents.playerSpawn.subscribe((eventData) => {
  if (!eventData.initialSpawn) return;
  const player = eventData.player;

  system.run(() => {
    player.sendMessage("§a[Стив] Мод загружен!");
    try {
      for (const dimId of ["overworld", "nether", "the_end"]) {
        try {
          const d = world.getDimension(dimId);
          for (const old of d.getEntities({ type: STEVE_ID })) {
            try { old.remove(); } catch (e) {}
          }
        } catch (e) {}
      }
      steveTasks.clear();
      steveStuck.clear();
      lastFace.clear();
      lastClick.clear();

      const dim = player.dimension;
      let steve;
      try {
        steve = dim.spawnEntity(STEVE_ID, {
          x: player.location.x + 1,
          y: player.location.y,
          z: player.location.z + 1
        });
      } catch (e) {
        steve = dim.spawnEntity(STEVE_ID, player.location);
      }
      steve.nameTag = "§aСтив-Помощник";
      setAttacking(steve, false);

      giveIfMissing(player, "minecraft:stick", WAND_NAME, ["§7ПКМ по блоку — Стив идёт туда"]);
      giveIfMissing(player, "minecraft:diamond_pickaxe", PICKAXE_NAME, ["§7ПКМ по блоку — Стив ломает его"]);
      player.sendMessage("§d[Стив] Ты получил Волшебную палочку и Волшебную кирку!");
    } catch (e) {
      player.sendMessage("§c[Ошибка] " + e.message);
    }
  });
});

function handleToolUse(player, item, providedBlock = null) {
  if (!item) return false;

  const isWand = item.typeId === "minecraft:stick" && item.nameTag === WAND_NAME;
  const isPick = item.typeId === "minecraft:diamond_pickaxe" && item.nameTag === PICKAXE_NAME;
  if (!isWand && !isPick) return false;

  const now = Date.now();
  const last = lastClick.get(player.id) || 0;
  if (now - last < 300) return true;
  lastClick.set(player.id, now);

  const steves = player.dimension.getEntities({
    location: player.location,
    maxDistance: 50,
    type: STEVE_ID
  });
  if (steves.length === 0) {
    player.sendMessage("§c[Стив] Стив не найден рядом!");
    return true;
  }

  let steve = steves[0];
  let best = 1e9;
  for (const s of steves) {
    const d = Math.sqrt(
      Math.pow(s.location.x - player.location.x, 2) +
      Math.pow(s.location.z - player.location.z, 2)
    );
    if (d < best) { best = d; steve = s; }
  }

  const block = providedBlock || getTargetBlock(player);
  if (!block || block.typeId === "minecraft:air") {
    player.sendMessage("§c[Стив] Не вижу блок перед тобой!");
    return true;
  }

  const bx = block.x ?? block.location?.x;
  const by = block.y ?? block.location?.y;
  const bz = block.z ?? block.location?.z;
  if (bx === undefined || by === undefined || bz === undefined) return true;

  stopNavigation(steve);
  try { steve.clearVelocity(); } catch (e) {}
  setAttacking(steve, false);

  const targetX = bx + 0.5;
  const targetY = by + 1;
  const targetZ = bz + 0.5;

  let navOk = false;
  try {
    steve.navigateTo({ x: targetX, y: targetY, z: targetZ }, { speedMultiplier: 1.2 });
    navOk = true;
  } catch (e) {}

  steveTasks.set(steve.id, {
    type: isWand ? "walk" : "break",
    x: targetX,
    y: targetY,
    z: targetZ,
    blockPos: { x: bx, y: by, z: bz },
    phase: "move",
    navOk,
    lastNavRetry: now,
    lastLock: 0,
    attackingSet: false
  });
  steveStuck.delete(steve.id);

  if (isWand) {
    player.sendMessage(`§a[Стив] Иду к X=${bx}, Y=${by}, Z=${bz}`);
  } else {
    player.sendMessage(`§b[Стив] Иду ломать ${block.typeId.replace("minecraft:", "")} (${bx}, ${by}, ${bz})`);
  }
  return true;
}

world.afterEvents.playerInteractWithBlock.subscribe((e) => {
  try { handleToolUse(e.player, e.itemStack, e.block); } catch (e) {}
});

world.afterEvents.itemUse.subscribe((e) => {
  try { handleToolUse(e.source, e.itemStack, null); } catch (e) {}
});

system.runInterval(() => {
  try {
    const players = world.getPlayers();
    const now = Date.now();

    for (const p of players) {
      const inv = p.getComponent("inventory");
      if (!inv) continue;
      const item = inv.container.getItem(p.selectedSlotIndex);
      if (!item) continue;
      const isTool =
        (item.typeId === "minecraft:stick" && item.nameTag === WAND_NAME) ||
        (item.typeId === "minecraft:diamond_pickaxe" && item.nameTag === PICKAXE_NAME);
      if (!isTool || !p.isSneaking) continue;
      const last = sneakCooldowns.get(p.id) || 0;
      if (now - last > 2000) {
        sneakCooldowns.set(p.id, now);
        handleToolUse(p, item, null);
      }
    }

    const seen = new Set();
    for (const p of players) {
      for (const steve of p.dimension.getEntities({ type: STEVE_ID })) {
        if (seen.has(steve.id)) continue;
        seen.add(steve.id);

        if (!steveTasks.has(steve.id)) continue;
        const task = steveTasks.get(steve.id);

        if (task.phase === "breaking") {
          const bp = task.blockPos;
          const block = steve.dimension.getBlock(bp);
          if (!block || block.typeId === "minecraft:air") {
            setAttacking(steve, false);
            steveTasks.delete(steve.id);
            steveStuck.delete(steve.id);
            continue;
          }

          stopNavigation(steve);
          try { steve.clearVelocity(); } catch (e) {}
          try {
            if (typeof steve.setRotation === "function") {
              steve.setRotation({ x: 0, y: task.lockYaw });
            }
          } catch (e) {}

          if (now - (task.lastLock || 0) > 500) {
            task.lastLock = now;
            const ddx = steve.location.x - task.lockX;
            const ddz = steve.location.z - task.lockZ;
            if (Math.abs(ddx) > 0.1 || Math.abs(ddz) > 0.1) {
              try {
                steve.teleport(
                  { x: task.lockX, y: task.lockY, z: task.lockZ },
                  { rotation: { x: 0, y: task.lockYaw } }
                );
              } catch (e) {}
            }
          }

          if (!task.attackingSet) {
            task.attackingSet = true;
            setAttacking(steve, true);
          }

          const elapsed = now - task.breakStart;

          if (now >= task.nextFx) {
            task.nextFx = now + 200;
            try {
              steve.dimension.spawnParticle("minecraft:critical_hit_emitter", {
                x: bp.x + 0.5, y: bp.y + 0.5, z: bp.z + 0.5
              });
            } catch (e) {}
            try {
              if (players[0]) {
                players[0].playSound("dig.stone", {
                  location: { x: bp.x + 0.5, y: bp.y + 0.5, z: bp.z + 0.5 },
                  volume: 0.6, pitch: 1.0
                });
              }
            } catch (e) {}
          }

          if (elapsed >= 1200) {
            const name = block.typeId.replace("minecraft:", "");
            try { block.setType("minecraft:air"); } catch (e) {}
            try {
              steve.dimension.spawnParticle("minecraft:critical_hit_emitter", {
                x: bp.x + 0.5, y: bp.y + 0.5, z: bp.z + 0.5
              });
            } catch (e) {}
            setAttacking(steve, false);
            if (players[0]) players[0].sendMessage(`§b[Стив] Сломал блок: ${name}`);
            steveTasks.delete(steve.id);
            steveStuck.delete(steve.id);
            try { steve.clearVelocity(); } catch (e) {}
          }
          continue;
        }

        const dx = task.x - steve.location.x;
        const dz = task.z - steve.location.z;
        const dy = task.y - steve.location.y;
        const hdist = Math.sqrt(dx * dx + dz * dz);

        if (task.type === "break") {
          const b = steve.dimension.getBlock(task.blockPos);
          if (!b || b.typeId === "minecraft:air") {
            stopNavigation(steve);
            try { steve.clearVelocity(); } catch (e) {}
            setAttacking(steve, false);
            steveTasks.delete(steve.id);
            steveStuck.delete(steve.id);
            continue;
          }
        }

        if (task.type === "walk" && hdist < 1.0 && Math.abs(dy) < 2) {
          stopNavigation(steve);
          try { steve.clearVelocity(); } catch (e) {}
          if (players[0]) players[0].sendMessage("§a[Стив] Пришёл к цели!");
          steveTasks.delete(steve.id);
          steveStuck.delete(steve.id);
          continue;
        }

        if (task.type === "break" && hdist < 1.8 && Math.abs(dy) < 2.5) {
          stopNavigation(steve);
          try { steve.clearVelocity(); } catch (e) {}

          const dx2 = task.x - steve.location.x;
          const dz2 = task.z - steve.location.z;
          const yaw = Math.atan2(-dx2, dz2) * 180 / Math.PI;

          task.lockX = steve.location.x;
          task.lockY = steve.location.y;
          task.lockZ = steve.location.z;
          task.lockYaw = yaw;
          task.lastLock = 0;
          task.attackingSet = false;
          task.phase = "breaking";
          task.breakStart = now;
          task.nextFx = 0;

          try {
            if (typeof steve.setRotation === "function") {
              steve.setRotation({ x: 0, y: yaw });
            }
          } catch (e) {}
          continue;
        }

        faceTarget(steve, task.x, task.z);

        let curSpeed = 0;
        try {
          const v = steve.getVelocity();
          curSpeed = Math.sqrt(v.x * v.x + v.z * v.z);
        } catch (e) {}

        if (task.navOk && curSpeed > 0.05) {
          // навигация работает
        } else {
          if (now - task.lastNavRetry > 1500) {
            task.lastNavRetry = now;
            try {
              steve.navigateTo({ x: task.x, y: task.y, z: task.z }, { speedMultiplier: 1.2 });
            } catch (e) {}
          }

          const factor = Math.min(1, hdist / 3);
          const impulse = 0.10 * factor;
          const nx = hdist > 0.001 ? dx / hdist : 0;
          const nz = hdist > 0.001 ? dz / hdist : 0;

          if (curSpeed < 0.32 || hdist < 2) {
            try {
              steve.applyImpulse({ x: nx * impulse, y: 0, z: nz * impulse });
            } catch (e) {}
          }
        }

        if (now - (task.lastDust || 0) > 200 && curSpeed > 0.05) {
          task.lastDust = now;
          try {
            steve.dimension.spawnParticle("minecraft:basic_smoke_particle", {
              x: steve.location.x + (Math.random() - 0.5) * 0.4,
              y: steve.location.y + 0.1,
              z: steve.location.z + (Math.random() - 0.5) * 0.4
            });
          } catch (e) {}
        }

        let st = steveStuck.get(steve.id);
        if (!st) { st = { x: steve.location.x, z: steve.location.z, t: now }; steveStuck.set(steve.id, st); }
        if (now - st.t > 1500) {
          const moved = Math.sqrt(
            Math.pow(steve.location.x - st.x, 2) + Math.pow(steve.location.z - st.z, 2)
          );
          if (moved < 0.35 && hdist > 2) {
            const nx = hdist > 0.001 ? dx / hdist : 0;
            const nz = hdist > 0.001 ? dz / hdist : 0;
            try {
              steve.applyImpulse({ x: nx * 0.12, y: 0.30, z: nz * 0.12 });
            } catch (e) {}
          }
          st.x = steve.location.x;
          st.z = steve.location.z;
          st.t = now;
        }
      }
    }
  } catch (e) {}
}, 2);
