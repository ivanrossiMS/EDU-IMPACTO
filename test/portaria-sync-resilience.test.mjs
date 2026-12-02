import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'

function readRepoFile(relPath) {
  return fs.readFileSync(path.join(process.cwd(), relPath), 'utf8')
}

test('Sincronizar_Catraca.py não marca portaria_sync como sincronizado quando catraca está offline ou falha', () => {
  const py = readRepoFile('Sincronizar_Catraca.py')

  // call_catraca_fcgi deve falhar explicitamente quando não houver sessão ativa
  assert.match(py, /def call_catraca_fcgi[\s\S]*?if not url or not session:\s*\n\s*raise RuntimeError/)

  // processar_fila_pendencias_erp verifica sessão antes e não engole falha dupla create/modify
  assert.match(py, /sess_url, sess_tok = obter_sessao_ativa\(cat\)/)
  assert.match(py, /if not user_saved:\s*\n\s*raise RuntimeError/)

  // Reconciliação periódica de alunos ativos faltantes nas catracas
  assert.match(py, /def reconciliar_alunos_faltantes_catracas/)
  assert.match(py, /include_active_students=1/)
})

test('sync-queue e processar-fila reprocessam erros e não marcam falha como sincronizado', () => {
  const syncQueue = readRepoFile('app/api/portaria/sync-queue/route.ts')
  assert.match(syncQueue, /\.in\('status', \['pendente', 'erro'\]\)/)
  assert.match(syncQueue, /include_active_students/)
  assert.match(syncQueue, /getActiveStudentsForReconciliation/)
  assert.match(syncQueue, /orphanDeviceIdsToClear/)
  assert.match(syncQueue, /\.upsert\(\{\s*aluno_id: String\(aluno_id\),\s*dispositivo_id: String\(dispositivo_id\)/)

  const processarFila = readRepoFile('app/api/portaria/processar-fila/route.ts')
  assert.match(processarFila, /\.in\('status', \['pendente', 'erro'\]\)/)
  // updateUser não deve mais ter catch {} vazio que mascara falha
  assert.doesNotMatch(processarFila, /await client\.updateUser\([\s\S]{0,120}catch\s*\{\s*\}/)
})

test('push/route.ts preserva fila para alunos com foto facial', () => {
  const pushRoute = readRepoFile('app/api/portaria/push/route.ts')
  assert.match(pushRoute, /isValidStudentPhoto\(aluno\?\.foto\)/)
  assert.match(pushRoute, /if \(hasPhoto\) \{\s*\n\s*return new NextResponse\('', \{ status: 200 \}\)/)
})

test('lib/portariaSync.ts e rotas de alunos garantem enfileiramento síncrono antes da resposta', () => {
  const portariaSync = readRepoFile('lib/portariaSync.ts')
  assert.match(portariaSync, /export async function enqueueStudentsForPortariaSync/)
  assert.match(portariaSync, /await client\.updateUser\(numericId, targetName\)/)
  assert.match(portariaSync, /dev\.configuracao\?\.password \|\| 'Pass1081\$'/)

  const alunosRoute = readRepoFile('app/api/alunos/route.ts')
  assert.match(alunosRoute, /await Promise\.race\(\[\s*\n\s*syncStudentToDevices\(savedStudent\.id, 'create'\)/)
  assert.match(alunosRoute, /await Promise\.race\(\[\s*\n\s*syncStudentToDevices\(savedStudent\.id, 'update'\)/)
  assert.match(alunosRoute, /await Promise\.race\(\[\s*\n\s*syncStudentToDevices\(studentId, 'delete'\)/)

  const importRoute = readRepoFile('app/api/importacao/alunos/route.ts')
  assert.match(importRoute, /enqueueStudentsForPortariaSync/)
})
