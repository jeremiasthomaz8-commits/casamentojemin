import assert from 'node:assert/strict'
import { test } from 'node:test'
import { buildPix, merchantText, validPixKey } from '../supabase/functions/wedding/pix.ts'

test('constructs a static Pix BR Code with exact cents, normalized locale and reference',()=>{
  const key='123e4567-e12b-12d1-a456-426655440000'
  const code=buildPix({key,name:'Jeremias & Yasmin',city:'Jundiaí'},135000,'JY123456789ABC')
  assert.match(code,/00020126580014br.gov.bcb.pix0136123e4567-e12b-12d1-a456-426655440000/)
  assert.match(code,/54071350\.005802BR/)
  assert.match(code,/6007JUNDIAI/)
  assert.match(code,/0514JY123456789ABC6304[A-F0-9]{4}$/)
  let remainder=0xffff
  for (const character of code.slice(0,-4)) {
    let mask=128
    while(mask) {
      const high=(remainder&0x8000)!==0
      const next=(character.charCodeAt(0)&mask)!==0
      remainder=(remainder<<1)&0xffff
      if(high!==next)remainder^=0x1021
      mask>>=1
    }
  }
  assert.equal(parseInt(code.slice(-4),16),remainder)
  assert.equal(merchantText('São João',15),'SAO JOAO')
})
test('rejects malformed payment configuration and invalid amounts',()=>{
  assert.equal(validPixKey('','random'),false)
  assert.equal(validPixKey('00000000000','cpf'),false)
  assert.equal(validPixKey('123e4567-e12b-12d1-a456-426655440000','random'),true)
  assert.throws(()=>buildPix({key:'x',name:'Teste',city:'Teste'},0,'JY1'),/invalid_pix/)
})
