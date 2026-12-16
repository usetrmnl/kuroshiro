<script setup lang="ts">
/** One row of the Devices section: what the Plugin is placed on, how it stands there, and the one thing to do. */
defineSlots<{
  name: () => unknown
  standing: () => unknown
  act: () => unknown
}>()
</script>

<template>
  <li class="place-row">
    <span class="who">
      <span class="name"><slot name="name" /></span>
      <span class="standing"><slot name="standing" /></span>
    </span>
    <span class="act"><slot name="act" /></span>
  </li>
</template>

<style scoped>
@layer components {
  .place-row {
    display: grid;
    grid-template-columns: minmax(0, var(--setting-label-width, 12.5rem)) minmax(0, 1fr) auto;
    align-items: center;
    gap: var(--space-1) var(--space-4);
    min-height: 3.25rem;
    padding: var(--space-2) 0;
  }

  .place-row + .place-row {
    border-top: var(--rule);
  }

  /* Wide: the grid below places the name and the standing itself. */
  .who {
    display: contents;
  }

  .name {
    min-width: 0;
    font-weight: var(--weight-medium);
    overflow-wrap: anywhere;
  }

  .standing {
    min-width: 0;
    color: var(--color-ink-soft);
    font-size: var(--text-sm);
    text-wrap: pretty;
  }

  .act {
    display: flex;
    justify-content: flex-end;
  }

  /* Phone: the name and the standing stack and the action sits beside them. When both do not fit on one line the action drops to a line of its own, and it is never wider than the row. */
  @media (max-width: 820px) {
    .place-row {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-2) var(--space-4);
    }

    .who {
      display: flex;
      flex: 1 1 auto;
      flex-direction: column;
      gap: var(--space-1);
      min-width: 0;
    }

    .act {
      flex: 0 1 auto;
      min-width: 0;
      max-width: 100%;
      margin-left: auto;
    }
  }
}
</style>
