import { describe, expect, it } from 'vitest'
import { describeField } from '../fieldDescription'

describe('a Plugin Field\'s description', () => {
  it('keeps the text and an http(s) link of a Recipe\'s description', () => {
    expect(describeField('Location in Latitude, find yours <a href="https://www.latlong.net/" class="underline" target="_blank">here</a>.')).toEqual([
      { text: 'Location in Latitude, find yours ' },
      { text: 'here', href: 'https://www.latlong.net/' },
      { text: '.' },
    ])
  })

  it('is its own text when it holds no markup', () => {
    expect(describeField('Where you watch the sky from')).toEqual([{ text: 'Where you watch the sky from' }])
  })

  it('drops every other tag and keeps its text', () => {
    expect(describeField('<b>Bold</b> and <em>soft</em><br>')).toEqual([{ text: 'Bold and soft' }])
  })

  it('drops a script with what it holds', () => {
    expect(describeField('a<script>alert(1)</script>b')).toEqual([{ text: 'ab' }])
  })

  it('gives text only for an img with a handler', () => {
    expect(describeField('x<img src=x onerror="alert(1)">y')).toEqual([{ text: 'xy' }])
  })

  it.each(['javascript:alert(1)', ' JavaScript:alert(1)', 'data:text/html,hi', '/relative', ''])('gives text only for a link to %j', (href) => {
    expect(describeField(`<a href="${href}">here</a>`)).toEqual([{ text: 'here' }])
  })

  it('gives text only for a link without an address', () => {
    expect(describeField('<a name="x">here</a>')).toEqual([{ text: 'here' }])
  })

  it('reads single-quoted and unquoted addresses and decodes entities in them', () => {
    expect(describeField('<a href=\'http://a.test/?x=1&amp;y=2\'>one</a><a href=https://b.test>two</a>')).toEqual([
      { text: 'one', href: 'http://a.test/?x=1&y=2' },
      { text: 'two', href: 'https://b.test' },
    ])
  })

  it('keeps entities as the text they stand for, never as markup', () => {
    expect(describeField('&lt;a href="https://x.test"&gt; &amp; &#169;')).toEqual([{ text: '<a href="https://x.test"> & ©' }])
  })

  it('keeps a stray < as text', () => {
    expect(describeField('1 < 2')).toEqual([{ text: '1 < 2' }])
  })
})
