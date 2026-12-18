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
  <!--
    Not fixed: after the page, which fills the height of the window (v-main grows), so that it shows at the bottom of
    a short page and is reached by scrolling down a long one.
  -->
  <v-footer
    height="40"
    class="flex-grow-0"
  >
    <a
      v-for="item in items"
      :key="item.title"
      :href="item.href"
      :title="item.title"
      class="d-inline-block mx-2 social-link"
      rel="noopener noreferrer"
      target="_blank"
    >
      <v-icon
        :icon="item.icon"
        :size="item.icon === '$vuetify' ? 24 : 16"
      />
    </a>
    <!-- Left out on a phone held upright, where it would run into the copyright -->
    <span
      class="text-caption text-disabled ml-2 d-none d-sm-inline"
      :title="`QSP web ${version}`"
    >v{{ version }}</span>

    <div
      class="text-caption text-disabled"
      style="position: absolute; right: 16px;"
    >
      &copy; 2026-{{ (new Date()).getFullYear() }} <span class="d-none d-sm-inline-block">Florian MAZEN (F4FEZ)</span>
      —
      <a
        class="text-decoration-none on-surface"
        href="https://www.gnu.org/licenses/agpl-3.0.html"
        rel="noopener noreferrer"
        target="_blank"
      >
        AGPLv3 License
      </a>
    </div>
  </v-footer>
</template>

<script setup lang="ts">
  const version = __APP_VERSION__

  const items = [
    {
      title: 'Vuetify GitHub',
      icon: `mdi-github`,
      href: 'https://github.com/Ham-QSP/Qsp',
    },

  ]
</script>

<style scoped lang="sass">
.social-link :deep(.v-icon)
  color: rgba(var(--v-theme-on-background), var(--v-disabled-opacity))
  text-decoration: none
  transition: .2s ease-in-out

  &:hover
    color: rgb(var(--v-theme-primary))
</style>
