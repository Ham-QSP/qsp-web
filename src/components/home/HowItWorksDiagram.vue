<!--
    Copyright (C) 2026 Florian MAZEN

    This program is free software: you can redistribute it and/or modify
    it under the terms of the GNU Affero General Public License as
    published by the Free Software Foundation, either version 3 of the
    License, or (at your option) any later version.

    This program is distributed in the hope that it will be useful,
    but WITHOUT ANY WARRANTY; without even the implied warranty of
    MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
    GNU Affero General Public License for more details.

    You should have received a copy of the GNU Affero General Public License
    along with this program.  If not, see <https://www.gnu.org/licenses/>.
-->

<template>
  <figure class="diagram">
    <svg
      class="diagram-wide"
      viewBox="0 0 760 460"
      role="img"
      aria-labelledby="dw-title dw-desc"
    >
      <title id="dw-title">How QSP connects your browser to your rig</title>
      <desc id="dw-desc">Your browser and the QSP agent next to your rig are joined by a direct, two-way, peer-to-peer connection carrying audio and control. The QSP services, drawn above in dashed lines, are only used to sign in and to introduce the browser and the agent to each other.</desc>
      <!-- QSP services (dashed: only used to connect) -->
      <rect
        class="d-svc"
        x="250"
        y="16"
        width="260"
        height="68"
        rx="10"
      />
      <text
        class="d-title"
        x="380"
        y="46"
        text-anchor="middle"
      >QSP services</text>
      <text
        class="d-sub"
        x="380"
        y="68"
        text-anchor="middle"
      >only used to connect</text>
      <line
        class="d-dash"
        x1="300"
        y1="84"
        x2="140"
        y2="258"
      />
      <line
        class="d-dash"
        x1="460"
        y1="84"
        x2="620"
        y2="258"
      />
      <text
        class="d-note"
        x="205"
        y="172"
        text-anchor="end"
      >sign in</text>
      <text
        class="d-note"
        x="555"
        y="172"
      >sign in</text>
      <text
        class="d-note"
        x="380"
        y="160"
        text-anchor="middle"
      >introduce browser</text>
      <text
        class="d-note"
        x="380"
        y="180"
        text-anchor="middle"
      >and agent</text>
      <!-- Browser -->
      <rect
        class="d-box"
        x="30"
        y="260"
        width="220"
        height="90"
        rx="10"
      />
      <text
        class="d-title"
        x="140"
        y="300"
        text-anchor="middle"
      >Your browser</text>
      <text
        class="d-sub"
        x="140"
        y="324"
        text-anchor="middle"
      >anywhere</text>
      <!-- Agent -->
      <rect
        class="d-box"
        x="510"
        y="260"
        width="220"
        height="90"
        rx="10"
      />
      <text
        class="d-title"
        x="620"
        y="300"
        text-anchor="middle"
      >QSP agent</text>
      <text
        class="d-sub"
        x="620"
        y="324"
        text-anchor="middle"
      >next to your rig</text>
      <!-- Direct connection (thick, two-way) -->
      <line
        class="d-direct"
        x1="270"
        y1="305"
        x2="490"
        y2="305"
      />
      <polygon
        class="d-head"
        points="252,305 276,289 276,321"
      />
      <polygon
        class="d-head"
        points="508,305 484,289 484,321"
      />
      <text
        class="d-strong"
        x="380"
        y="279"
        text-anchor="middle"
      >Direct connection</text>
      <text
        class="d-label"
        x="380"
        y="342"
        text-anchor="middle"
      >audio + control</text>
      <text
        class="d-sub"
        x="380"
        y="362"
        text-anchor="middle"
      >peer to peer (WebRTC)</text>
      <!-- Rig -->
      <line
        class="d-link"
        x1="620"
        y1="350"
        x2="620"
        y2="400"
      />
      <text
        class="d-sub"
        x="632"
        y="380"
      >CAT + audio</text>
      <rect
        class="d-box"
        x="550"
        y="400"
        width="140"
        height="46"
        rx="8"
      />
      <text
        class="d-label"
        x="620"
        y="429"
        text-anchor="middle"
      >Your rig</text>
    </svg>
    <svg
      class="diagram-narrow"
      viewBox="0 0 360 560"
      role="img"
      aria-labelledby="dn-title dn-desc"
    >
      <title id="dn-title">How QSP connects your browser to your rig</title>
      <desc id="dn-desc">Your browser and the QSP agent next to your rig are joined by a direct, two-way, peer-to-peer connection carrying audio and control. The QSP services, drawn above in dashed lines, are only used to sign in and to introduce the browser and the agent to each other.</desc>
      <rect
        class="d-svc"
        x="40"
        y="10"
        width="270"
        height="64"
        rx="10"
      />
      <text
        class="d-title"
        x="175"
        y="38"
        text-anchor="middle"
      >QSP services</text>
      <text
        class="d-sub"
        x="175"
        y="60"
        text-anchor="middle"
      >only used to connect</text>
      <line
        class="d-dash"
        x1="120"
        y1="74"
        x2="120"
        y2="168"
      />
      <polyline
        class="d-dash"
        points="310,42 342,42 342,405 222,405"
      />
      <text
        class="d-note"
        x="110"
        y="126"
        text-anchor="end"
      >sign in</text>
      <text
        class="d-note"
        x="132"
        y="116"
      >introduce browser</text>
      <text
        class="d-note"
        x="132"
        y="136"
      >and agent</text>
      <text
        class="d-note"
        x="332"
        y="396"
        text-anchor="end"
      >sign in</text>
      <rect
        class="d-box"
        x="20"
        y="170"
        width="200"
        height="70"
        rx="10"
      />
      <text
        class="d-title"
        x="120"
        y="200"
        text-anchor="middle"
      >Your browser</text>
      <text
        class="d-sub"
        x="120"
        y="222"
        text-anchor="middle"
      >anywhere</text>
      <line
        class="d-direct"
        x1="120"
        y1="260"
        x2="120"
        y2="350"
      />
      <polygon
        class="d-head"
        points="120,242 104,266 136,266"
      />
      <polygon
        class="d-head"
        points="120,368 104,344 136,344"
      />
      <text
        class="d-strong"
        x="146"
        y="286"
      >Direct connection</text>
      <text
        class="d-label"
        x="146"
        y="310"
      >audio + control</text>
      <text
        class="d-sub"
        x="146"
        y="332"
      >peer to peer (WebRTC)</text>
      <rect
        class="d-box"
        x="20"
        y="370"
        width="200"
        height="70"
        rx="10"
      />
      <text
        class="d-title"
        x="120"
        y="400"
        text-anchor="middle"
      >QSP agent</text>
      <text
        class="d-sub"
        x="120"
        y="422"
        text-anchor="middle"
      >next to your rig</text>
      <line
        class="d-link"
        x1="120"
        y1="440"
        x2="120"
        y2="494"
      />
      <text
        class="d-sub"
        x="132"
        y="472"
      >CAT + audio</text>
      <rect
        class="d-box"
        x="50"
        y="494"
        width="140"
        height="46"
        rx="8"
      />
      <text
        class="d-label"
        x="120"
        y="523"
        text-anchor="middle"
      >Your rig</text>
    </svg>
    <figcaption>
      Once introduced, your browser and the agent talk to each other directly. Audio and control never pass through QSP
      servers.
    </figcaption>
  </figure>
</template>

<style scoped lang="sass">
.diagram
  margin: 0 auto 32px
  max-width: 820px
  --fg: rgb(var(--v-theme-on-background))
  --muted: rgba(var(--v-theme-on-background), 0.62)
  --surface: rgb(var(--v-theme-surface))
  --direct: rgb(var(--v-theme-primary))

  svg
    display: block
    width: 100%
    height: auto
    color: var(--fg)

  .diagram-narrow
    display: none
    max-width: 400px
    margin-inline: auto

  @media (max-width: 560px)
    .diagram-wide
      display: none
    .diagram-narrow
      display: block

  figcaption
    text-align: center
    color: var(--muted)
    margin-top: 12px
    font-size: 0.95rem

  text
    fill: currentColor
    font-family: inherit

  .d-title
    font-size: 18px
    font-weight: 700
  .d-strong
    font-size: 17px
    font-weight: 700
    fill: var(--direct)
  .d-label
    font-size: 15px
    font-weight: 600
  .d-sub
    font-size: 13px
    fill: var(--muted)
  .d-note
    font-size: 14px
    font-style: italic
    fill: var(--muted)
  .d-box
    fill: var(--surface)
    stroke: currentColor
    stroke-width: 2
  .d-svc
    fill: none
    stroke: var(--muted)
    stroke-width: 2
    stroke-dasharray: 8 6
  .d-dash
    fill: none
    stroke: var(--muted)
    stroke-width: 2
    stroke-dasharray: 6 6
  .d-link
    stroke: currentColor
    stroke-width: 2
  .d-direct
    stroke: var(--direct)
    stroke-width: 12
    stroke-linecap: butt
  .d-head
    fill: var(--direct)
</style>
