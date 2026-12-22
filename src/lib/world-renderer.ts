import type { RoomObstacle, RoomZone } from "./game-types";
import { WORLD_HEIGHT, WORLD_WIDTH } from "./seeded-rng";

export function drawPerson(
  ctx: CanvasRenderingContext2D,
  opts: {
    x: number;
    y: number;
    facing: number;
    walkPhase: number;
    isMoving: boolean;
    jacketColor: string;
    hairColor: string;
    skinColor?: string;
    auraColor?: string;
    auraProgress?: number;
    isDashing?: boolean;
    label?: string;
  }
) {
  const {
    x,
    y,
    facing,
    walkPhase,
    isMoving,
    jacketColor,
    hairColor,
    skinColor = "#F3C6A5",
    auraColor,
    auraProgress = 1,
    isDashing = false,
    label,
  } = opts;

  const swing = isMoving ? Math.sin(walkPhase * 10) * 5 : 0;
  const bob = isMoving ? Math.abs(Math.cos(walkPhase * 10)) * 2.5 : Math.sin(walkPhase * 2) * 1;

  // Clarity aura ring under feet
  if (auraColor) {
    ctx.save();
    ctx.strokeStyle = auraColor;
    ctx.lineWidth = 3.5;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.arc(
      x,
      y + 10,
      21,
      -Math.PI / 2,
      -Math.PI / 2 + Math.PI * 2 * Math.max(0, Math.min(1, auraProgress))
    );
    ctx.stroke();
    ctx.restore();
  }

  // Soft ground shadow
  ctx.save();
  ctx.fillStyle = "rgba(20, 17, 15, 0.22)";
  ctx.beginPath();
  ctx.ellipse(x, y + 14, 13, 6, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Animated feet / legs
  ctx.save();
  ctx.fillStyle = "#2D2A32";
  ctx.beginPath();
  ctx.roundRect(x - 7, y + 6 + swing * 0.6, 5.5, 9, 3);
  ctx.roundRect(x + 1.5, y + 6 - swing * 0.6, 5.5, 9, 3);
  ctx.fill();
  ctx.restore();

  // Swinging arms
  ctx.save();
  ctx.fillStyle = jacketColor;
  ctx.beginPath();
  ctx.roundRect(x - 14, y - 3 - swing * 0.5 - bob, 5, 11, 2.5);
  ctx.roundRect(x + 9, y - 3 + swing * 0.5 - bob, 5, 11, 2.5);
  ctx.fill();
  ctx.restore();

  // Rounded hoodie / torso
  ctx.save();
  ctx.fillStyle = isDashing ? "#2F855A" : jacketColor;
  ctx.beginPath();
  ctx.roundRect(x - 10, y - 5 - bob, 20, 15, 8);
  ctx.fill();
  // Subtle hoodie collar
  ctx.fillStyle = "rgba(255,255,255,0.22)";
  ctx.beginPath();
  ctx.roundRect(x - 6, y - 5 - bob, 12, 4, 2);
  ctx.fill();
  ctx.restore();

  // Head
  const headY = y - 13 - bob;
  ctx.save();
  ctx.fillStyle = skinColor;
  ctx.beginPath();
  ctx.arc(x, headY, 10.5, 0, Math.PI * 2);
  ctx.fill();

  // Rounded hair cap
  ctx.fillStyle = hairColor;
  ctx.beginPath();
  ctx.arc(x, headY - 2, 10.8, Math.PI * 0.95, Math.PI * 2.05);
  ctx.fill();

  // Expressive eyes looking in facing direction
  const lookX = Math.cos(facing) * 3.2;
  const lookY = Math.sin(facing) * 2.0;
  ctx.fillStyle = "#1E1B18";
  ctx.beginPath();
  ctx.arc(x - 3.3 + lookX, headY + 1 + lookY, 1.6, 0, Math.PI * 2);
  ctx.arc(x + 3.3 + lookX, headY + 1 + lookY, 1.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  if (label) {
    ctx.save();
    ctx.font = "600 10px system-ui, sans-serif";
    const tw = ctx.measureText(label).width + 12;
    ctx.fillStyle = "rgba(30, 27, 24, 0.78)";
    ctx.beginPath();
    ctx.roundRect(x - tw / 2, headY - 24, tw, 15, 7.5);
    ctx.fill();
    ctx.fillStyle = "#FAF6F0";
    ctx.textAlign = "center";
    ctx.fillText(label, x, headY - 13);
    ctx.restore();
  }
}

export function drawWorldBackdrop(
  ctx: CanvasRenderingContext2D,
  time: number,
  zones: RoomZone[],
  obstacles: RoomObstacle[],
  micUnlocked: boolean,
  circleCooldown: number,
  breakthroughs: number,
  requiredBreakthroughs: number
) {
  // Warm twilight courtyard grass/stone base
  const grad = ctx.createLinearGradient(0, 0, 0, WORLD_HEIGHT);
  grad.addColorStop(0, "#E9E3D5");
  grad.addColorStop(1, "#F4EFE4");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, WORLD_WIDTH, WORLD_HEIGHT);

  // Smooth rounded stone pathways connecting all 4 zones
  ctx.save();
  ctx.strokeStyle = "#DED5C3";
  ctx.lineWidth = 44;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.beginPath();
  ctx.moveTo(130, 100);
  ctx.lineTo(WORLD_WIDTH - 130, 100);
  ctx.lineTo(WORLD_WIDTH - 130, WORLD_HEIGHT - 95);
  ctx.lineTo(130, WORLD_HEIGHT - 95);
  ctx.closePath();
  ctx.stroke();

  // Cross path through center
  ctx.beginPath();
  ctx.moveTo(140, 100);
  ctx.lineTo(WORLD_WIDTH - 140, WORLD_HEIGHT - 95);
  ctx.moveTo(WORLD_WIDTH - 140, 100);
  ctx.lineTo(140, WORLD_HEIGHT - 95);
  ctx.stroke();
  ctx.restore();

  // Central courtyard deck
  ctx.save();
  ctx.fillStyle = "#EDE4D3";
  ctx.beginPath();
  ctx.roundRect(230, 115, 500, 370, 42);
  ctx.fill();
  ctx.strokeStyle = "#D8CCB8";
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.restore();

  // 4 Interactive World Places
  for (const z of zones) {
    const isMicOpen = z.id === "open_mic" && micUnlocked;
    ctx.save();
    ctx.shadowColor = "rgba(30,27,24,0.08)";
    ctx.shadowBlur = 12;
    ctx.fillStyle = isMicOpen ? "#D8F3DC" : z.color;
    ctx.strokeStyle = isMicOpen ? "#2F855A" : z.borderColor;
    ctx.lineWidth = isMicOpen ? 3 : 2;
    ctx.beginPath();
    ctx.roundRect(z.x, z.y, z.w, z.h, 24);
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    // Zone-specific environmental props
    if (z.id === "quiet_rooftop") {
      // Soft lantern glow
      const glow = ctx.createRadialGradient(
        z.x + z.w / 2,
        z.y + 30,
        4,
        z.x + z.w / 2,
        z.y + 30,
        64
      );
      glow.addColorStop(0, "rgba(127, 176, 147, 0.35)");
      glow.addColorStop(1, "rgba(127, 176, 147, 0)");
      ctx.fillStyle = glow;
      ctx.fillRect(z.x, z.y, z.w, z.h);
    } else if (z.id === "open_mic") {
      // Spotlight + mic stand icon on stage
      const cx = z.x + z.w / 2;
      const cy = z.y + 26;
      ctx.save();
      ctx.strokeStyle = isMicOpen ? "#2F855A" : "#5C7C99";
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(cx, cy + 12);
      ctx.lineTo(cx, cy - 2);
      ctx.stroke();
      ctx.fillStyle = isMicOpen ? "#2F855A" : "#5C7C99";
      ctx.beginPath();
      ctx.arc(cx, cy - 5, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    } else if (z.id === "group_circle") {
      // 3 little NPC crowd people standing around the circle!
      const crowd = [
        { ox: 34, oy: 28, j: "#9D4B6E", h: "#2D2420" },
        { ox: z.w - 34, oy: 28, j: "#3A6B8C", h: "#4A3525" },
        { ox: z.w / 2, oy: 20, j: "#B86B28", h: "#1E1B18" },
      ];
      for (const c of crowd) {
        drawPerson(ctx, {
          x: z.x + c.ox,
          y: z.y + c.oy,
          facing: Math.PI / 2,
          walkPhase: time,
          isMoving: false,
          jacketColor: c.j,
          hairColor: c.h,
        });
      }
    }

    ctx.fillStyle = "#1E1B18";
    ctx.font = "700 12.5px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(z.label, z.x + z.w / 2, z.y + z.h - 28);
    ctx.fillStyle = "#5C544B";
    ctx.font = "500 10.5px system-ui, sans-serif";
    ctx.fillText(
      z.id === "open_mic"
        ? micUnlocked
          ? "OPEN — WALK ON STAGE!"
          : `Break ${Math.max(0, requiredBreakthroughs - breakthroughs)} more filter(s)`
        : z.id === "group_circle" && circleCooldown > 0
        ? `Cooldown ${Math.ceil(circleCooldown)}s`
        : z.subtitle,
      z.x + z.w / 2,
      z.y + z.h - 12
    );
  }

  // Smooth rounded benches, walls & swaying planters
  for (const obs of obstacles) {
    ctx.save();
    ctx.shadowColor = "rgba(30, 27, 24, 0.14)";
    ctx.shadowBlur = 14;
    ctx.shadowOffsetY = 6;
    ctx.fillStyle = obs.color;
    ctx.beginPath();
    ctx.roundRect(obs.x, obs.y, obs.w, obs.h, obs.radius);
    ctx.fill();
    ctx.restore();

    if (obs.kind === "planter") {
      // Swaying leafy crown
      const sway = Math.sin(time * 2 + obs.x) * 2;
      ctx.fillStyle = "#5A8B6E";
      ctx.beginPath();
      ctx.arc(
        obs.x + obs.w / 2 + sway,
        obs.y + obs.h / 2 - 4,
        obs.w * 0.34,
        0,
        Math.PI * 2
      );
      ctx.fill();
    } else {
      ctx.fillStyle = "rgba(255,255,255,0.28)";
      ctx.beginPath();
      ctx.roundRect(
        obs.x + 8,
        obs.y + 8,
        Math.max(12, obs.w - 16),
        Math.max(12, obs.h - 16),
        Math.max(8, obs.radius - 6)
      );
      ctx.fill();
    }
  }

  // Ambient floating dust motes / rooftop fireflies
  for (let i = 0; i < 14; i++) {
    const fx = ((i * 173 + time * 14) % (WORLD_WIDTH - 80)) + 40;
    const fy = ((i * 97 + Math.sin(time + i) * 22) % (WORLD_HEIGHT - 80)) + 40;
    ctx.fillStyle = "rgba(255, 248, 220, 0.55)";
    ctx.beginPath();
    ctx.arc(fx, fy, 2.2, 0, Math.PI * 2);
    ctx.fill();
  }
}
