import type {
  CampanhaCorTema,
  CampanhaEtapaConfig,
  CloneSectionKey,
  ConvenioConfig,
  DescontoAtalhoConfig,
  GradeDescontoColunaConfig,
  MaterialConfig,
  SegmentoTurnoData,
  SerieConfig,
  ServicosAnoConfig,
  ValoresAnoConfig,
  ValoresWhatsAppTemplate,
} from './types'

export const DEFAULT_VALORES_TEMPLATES: ValoresWhatsAppTemplate[] = [
  {
    id: 'proposta-valores',
    titulo: 'PROPOSTA NOVOS ALUNOS (2027)',
    descricao: 'Orçamento com mensalidade promocional, matrícula e benefícios pedagógicos.',
    conteudo: `🏫 *COLÉGIO IMPACTO • ANO LETIVO 2027*
📋 *Proposta de Matrícula & Valores*

Olá! Tudo bem?
Seguem as informações e valores detalhados para o Colégio Impacto:

💰 *MENSALIDADES & BENEFÍCIOS:*
• Formação de excelência com acompanhamento pedagógico individualizado
• Condições promocionais de campanha com desconto especial por pontualidade
• Projetos socioemocionais, metodologia ativa e estrutura moderna

🎁 *MATRÍCULA ANTECIPADA:*
• Condições especiais de campanha por tempo limitado
💳 *Parcelamento facilitado da matrícula em até 5x sem juros no cartão de crédito.*

Estamos à inteira disposição para agendar uma visita guiada e formalizar a matrícula!
📍 *Colégio Impacto* – Educação que transforma! ✨`
  },
  {
    id: 'rematriculas',
    titulo: 'REMATRÍCULAS VETERANOS (2027)',
    descricao: 'Condições exclusivas e prioritárias para renovação de alunos da casa.',
    conteudo: `🎒 *COLÉGIO IMPACTO • REMATRÍCULAS 2027*
🌟 *Condições Exclusivas para Alunos Veteranos*

Olá! Tudo bem?
Apresentamos as condições especiais de Rematrícula para o Ano Letivo 2027:

💰 *MENSALIDADES & VANTAGENS:*
• Tabela promocional com condições prioritárias para famílias parceiras
• Continuidade pedagógica, projetos socioemocionais e inovação constante

🎁 *REMATRÍCULA ANTECIPADA:*
• Condições com descontos exclusivos de antecipação
💳 *Parcelamento facilitado em até 5x no cartão de crédito sem juros.*

As condições promocionais e a garantia da vaga no turno atual são exclusivas durante a campanha. Vamos garantir a vaga para 2027?
📍 *Colégio Impacto* – Onde o futuro começa hoje! 💙`
  },
  {
    id: 'documentacao',
    titulo: 'DOCUMENTAÇÃO PARA MATRÍCULA',
    descricao: 'Checklist completo de documentos do aluno e responsáveis.',
    conteudo: `📋 *COLÉGIO IMPACTO • DOCUMENTAÇÃO DE MATRÍCULA 2027*

Olá! Tudo bem?
Para efetivar a matrícula, segue a relação de documentos necessários:

👤 *Do Aluno:*
• Certidão de Nascimento / RG e CPF do aluno
• 1 Foto 3x4 recente
• Declaração de Transferência ou Histórico Escolar original
• Declaração de Quitação da escola anterior
• Cópia da Carteira de Vacinação atualizada
• Laudo médico ou relatório de saúde (quando aplicável)

👥 *Dos Responsáveis (Financeiro e Pedagógico):*
• Cópia do RG e CPF
• Comprovante de Residência recente (água, luz ou gás)

📍 *Atendimento Secretaria:* Segunda a Sexta, das 07h30 às 18h00.
Dúvidas ou envio de documentos digitais: basta nos responder por este WhatsApp! 🏫✨`
  },
  {
    id: 'extras',
    titulo: 'AULAS EXTRACURRICULARES',
    descricao: 'Modalidades esportivas e artísticas disponíveis no contraturno escolar.',
    conteudo: `⚽🎨 *COLÉGIO IMPACTO • AULAS EXTRACURRICULARES 2027*

Desenvolvimento motor, criatividade, disciplina e muita integração para os estudantes!

🌟 *Modalidades Disponíveis:*
🩰 *Ballet*
💃 *Jazz*
⚽ *Futsal*
🥋 *Judô*
🤸‍♀️ *Ginástica Rítmica*

💰 *Investimento:* *R$ 180,00 / mês*
⏰ *Frequência:* 2 aulas por semana
📌 *Observação:* Os horários de cada turma serão alinhados e confirmados no início do ano letivo.

Deseja garantir a pré-inscrição do seu filho(a) em alguma das modalidades? Ficamos à disposição! 💙`
  },
  {
    id: 'inicio-aulas',
    titulo: 'INÍCIO DAS AULAS 2027',
    descricao: 'Cronograma oficial de volta às aulas separado por segmento.',
    conteudo: `🗓️🔔 *COLÉGIO IMPACTO • INÍCIO DAS AULAS 2027*

Confira o calendário oficial de início do Ano Letivo 2027 para cada segmento:

👶 *Villa Baby (Níveis 1 e 2):*
📅 Início: *12/01/2027*

🧸 *Educação Infantil (Níveis 3 a 5) & Fundamental I (1º ao 5º ano):*
📅 Início: *26/01/2027*

📚 *Ensino Fundamental II (6º ao 9º ano):*
📅 Início: *28/01/2027*

🎓 *Ensino Médio (1ª a 3ª série - Terceirão):*
📅 Início: *02/02/2027*

Estamos preparando um ano letivo repleto de aprendizado, descobertas e conquistas! Sejam muito bem-vindos! 🏫🎒✨`
  },
  {
    id: 'horarios',
    titulo: 'HORÁRIOS DE ENTRADA E SAÍDA',
    descricao: 'Horários dos turnos da manhã, tarde, integral e períodos de tolerância.',
    conteudo: `⏰🚪 *COLÉGIO IMPACTO • HORÁRIOS DE ENTRADA E SAÍDA*

Organize a rotina da sua família com os horários de funcionamento das aulas:

🧸 *Educação Infantil:*
• Matutino: *07h00 às 11h00*
• Vespertino: *13h00 às 17h00*

📘 *Ensino Fundamental I (1º ao 5º ano):*
• Matutino: *07h00 às 11h20*
• Vespertino: *13h00 às 17h20*

🌟 *Período Integral (Infantil e Fundamental):*
• Horário: *07h00 às 17h20*

📗 *Ensino Fundamental II (6º ao 9º ano):*
• Matutino: *07h00 às 11h30*
• Vespertino: *13h00 às 17h30*

🎓 *Ensino Médio:*
• Turno Manhã: *07h00 às 12h30*

⏳ *Tolerância de Saída:*
• Turno Matutino: *até às 12h20*
• Turno Vespertino e Integral: *até às 18h20*

A pontualidade contribui diretamente com o rendimento e a segurança de todos os alunos! 🏫💙`
  },
  {
    id: 'descontos',
    titulo: 'DESCONTOS PARA FAMÍLIAS',
    descricao: 'Benefícios para irmãos, servidores públicos e diálogo com a direção.',
    conteudo: `🎉💙 *COLÉGIO IMPACTO • DESCONTOS ESPECIAIS PARA SUA FAMÍLIA!*

Oferecemos condições especiais para você fazer parte da nossa comunidade escolar:

👨‍👩‍👧‍👦 *Desconto Irmãos:*
• *10% de desconto* na mensalidade para um dos irmãos!

👩‍💼 *Funcionários Públicos:*
• *11% de desconto* nas mensalidades para *todos os filhos!*

🏫✨ *Visita Presencial:*
Venha conhecer de perto nossa estrutura e descobrir tudo o que nossa proposta pedagógica oferece para o pleno desenvolvimento do seu filho!

💬 *Na visita, converse pessoalmente com a direção sobre a possibilidade de um desconto especial para sua família!*

📲 Agende sua visita e venha fazer parte da família Colégio Impacto! 💙`
  },
  {
    id: 'garantia-vaga',
    titulo: 'GARANTIA DE VAGA (REMATRÍCULAS)',
    descricao: 'Aviso sobre prioridade de vaga até 30/11 e abertura para externos.',
    conteudo: `📢💙 *COLÉGIO IMPACTO • GARANTA A VAGA DO SEU FILHO!*

📅 *Até 30/11*, nossos alunos têm prioridade exclusiva para renovar a matrícula com vaga e turno garantidos!

⚠️ *Atenção:* Após essa data, abriremos as matrículas para *novos alunos*, que poderão ocupar as vagas dos estudantes que ainda não tiverem concluído a rematrícula.

💳 *Facilite seu planejamento:*
• Parcelamento facilitado da matrícula em até *5x sem juros no cartão de crédito!*

✍️ *Importante:*
A rematrícula só será efetivada e a vaga garantida após a confirmação do pagamento e a assinatura do contrato.

Não deixe para a última hora! Queremos continuar construindo momentos e grandes conquistas com sua família! 🏫🎒💙`
  },
  {
    id: 'integral',
    titulo: 'ATIVIDADES NO INTEGRAL',
    descricao: 'Grade pedagógica, lúdica e de apoio nas atividades do contraturno.',
    conteudo: `🌟🏫 *COLÉGIO IMPACTO • ATIVIDADES NO PERÍODO INTEGRAL*

Uma rotina enriquecedora, acolhedora e segura com diversas atividades inclusas:

♟️ *Xadrez:* Estímulo ao raciocínio lógico, foco e tomada de decisões
🇬🇧 *Inglês:* Vivência do idioma de forma natural e interativa
📚 *Reforço & Tarefas:* Supervisão diária e acompanhamento nos deveres de casa
🏃 *Recreação & Atividades Físicas:* Esportes, expressão corporal e convivência
🍎 *Alimentação:* Cardápio equilibrado com almoço e lanches nutritivos

Mais tranquilidade para o seu dia a dia e um desenvolvimento pleno para o seu filho! Venha conhecer! 💙`
  },
  {
    id: 'transferencia',
    titulo: 'ORIENTAÇÕES DE TRANSFERÊNCIA',
    descricao: 'Procedimentos regimentais para solicitação de transferência.',
    conteudo: `📄🏛️ *COLÉGIO IMPACTO • INFORMAÇÕES DE TRANSFERÊNCIA*

Para a formalização de transferência escolar, seguem as orientações da nossa secretaria:

1️⃣ *Requerimento Formal:*
O pedido de transferência deverá ser formalizado por escrito através de requerimento solicitado presencialmente na secretaria da escola.

2️⃣ *Regularização Financeira:*
O contratante deverá realizar o pagamento das parcelas vencidas, a do mês da rescisão, bem como a quitação da taxa rescisória prevista no contrato de prestação de serviços educacionais.

3️⃣ *Prazos de Documentação:*
• *Declaração Provisória de Transferência:* Emitida de imediato no ato do requerimento.
• *Guia Original de Transferência / Histórico:* Prazo de até *15 dias* para expedição.

Qualquer dúvida, nossa secretaria está à disposição para orientar! 🏫`
  },
  {
    id: 'provas-2ch',
    titulo: '2ª CHAMADA DE PROVAS',
    descricao: 'Normas, taxa por matéria e agendamento de avaliação substitutiva.',
    conteudo: `📝📌 *COLÉGIO IMPACTO • 2ª CHAMADA DE PROVAS*

Olá! Para solicitar a 2ª chamada de prova por ausência justificada, confira o procedimento:

📱 *Como Solicitar:*
O requerimento pode ser solicitado diretamente por aqui no WhatsApp (enviamos o documento para assinatura digital) ou presencialmente na secretaria da escola.

💰 *Taxa de Avaliação:*
• *R$ 40,00 por matéria*, a ser quitado no ato do requerimento.

📅 *Agendamento:*
Após a confirmação da taxa e do pedido, a coordenadora pedagógica agendará a data e o horário da avaliação substitutiva.

Fique atento aos prazos escolares para requerer sua prova! Ficamos à disposição. 🏫📚`
  },
  {
    id: 'ensino',
    titulo: 'ENSINO DO COLÉGIO IMPACTO',
    descricao: 'Apresentação da proposta pedagógica, valores e compromisso com o futuro.',
    conteudo: `💙✨ *COLÉGIO IMPACTO • APRENDER COM PROFUNDIDADE*

*Aprender com profundidade. Crescer com confiança. Preparar-se para a vida.*

No *Colégio Impacto*, o futuro começa com uma base sólida de conhecimento. Valorizamos o ensino estruturado com metodologia que:
🧠 Estimula o raciocínio lógico e o pensamento crítico
💡 Fortalece a autonomia e as habilidades socioemocionais
🎯 Prepara cada estudante com excelência para os grandes vestibulares e para o mundo

Nossa missão vai além dos conteúdos: buscamos formar pessoas preparadas para pensar por si mesmas, tomar decisões conscientes e liderar seus caminhos.

🏫 Venha nos visitar e descobrir como podemos fazer parte da história de conquistas do seu filho! 🚀`
  },
  {
    id: 'material',
    titulo: 'LIVROS E SISTEMAS DIDÁTICOS',
    descricao: 'Materiais pedagógicos: Sistema BRINCANDO (Brasil) e Sistema pH.',
    conteudo: `📚✨ *COLÉGIO IMPACTO • LIVROS E SISTEMAS DIDÁTICOS*

Cada etapa do aprendizado merece uma base forte para impulsionar novas conquistas!

🧩 *Educação Infantil e Fundamental I (Nível 2 ao 5º ano):*
Adotamos o *Sistema de Ensino BRINCANDO, da Editora Brasil*, com proposta pedagógica moderna que conecta o aprendizado às necessidades da criança, despertando o prazer de aprender!

🎓 *Ensino Fundamental II e Ensino Médio (6º ano ao Terceirão):*
Contamos com o prestigiado *Sistema de Ensino pH*, reconhecido nacionalmente pelos conteúdos de excelência e resultados de destaque no *ENEM e principais vestibulares*.

💙 Unimos aluno no centro, capacitação docente e material de excelência para transformar potencial em aprovação e sucesso! 🚀`
  },
  {
    id: 'visita',
    titulo: 'AGENDAMENTO DE VISITA GUIADA',
    descricao: 'Convite acolhedor para a família conhecer as instalações e a coordenação.',
    conteudo: `🏫☕ *COLÉGIO IMPACTO • AGENDAMENTO DE VISITA GUIADA*

Olá! É uma alegria imensa receber o seu contato com o *Colégio Impacto*! ✨

Aqui unimos excelência acadêmica, acolhimento socioemocional e estrutura completa para o pleno desenvolvimento do seu filho(a).

Gostaríamos de convidá-los para um café especial e uma *Visita Guiada Personalizada* com a nossa Equipe de Coordenação:
🗓 *Disponibilidade:* Segunda a Sexta-feira
⏰ *Horários flexíveis:* Manhã ou Tarde

Qual seria o melhor dia e horário para recebê-los com carinho? Ficamos à disposição! 💙🎒`
  },
  {
    id: 'contrato-online',
    titulo: 'ASSINATURA DIGITAL DO CONTRATO',
    descricao: 'Instruções para conclusão rápida e digital da matrícula.',
    conteudo: `📱✍️ *COLÉGIO IMPACTO • ASSINATURA DIGITAL DO CONTRATO*

Olá! Parabéns por dar esse passo tão importante no futuro do seu filho(a)! 🎉📚

Para sua total comodidade e segurança, a efetivação da matrícula é 100% online:

📲 *Como Concluir em Poucos Minutos:*
1️⃣ Acesse o link enviado no seu WhatsApp/E-mail
2️⃣ Confira os dados cadastrais e as condições do plano contratado
3️⃣ Clique em "Assinar Digitalmente" na própria tela do seu smartphone
4️⃣ Conclua o pagamento da matrícula (PIX, Boleto ou em até 5x no Cartão sem juros)

Nossa secretaria segue à disposição para auxiliá-lo em qualquer etapa! 🏫✨`
  },
  {
    id: 'vivencia',
    titulo: 'DIA DE VIVÊNCIA & AULA EXPERIMENTAL',
    descricao: 'Convite para o aluno participar de um dia de oficinas práticas gratuitas.',
    conteudo: `🎨🔬 *COLÉGIO IMPACTO • DIA DE VIVÊNCIA & AULA EXPERIMENTAL*

Olá! Que tal proporcionar uma experiência inesquecível para o seu filho(a)? ✨

Convidamos ele(a) para passar uma manhã ou tarde conosco em um *Dia de Vivência no Colégio Impacto*!

Nesse dia especial, ele(a) poderá:
✅ Participar de oficinas práticas (Laboratório de Ciências, Robótica e Maker)
✅ Conhecer a nossa metodologia de perto e interagir com os professores
✅ Fazer novos amigos em um ambiente acolhedor e estimulante

Tudo 100% gratuito e sem compromisso! Qual dia da próxima semana seria ideal para agendarmos? 📅🎒✨`
  }
]

export const DEFAULT_SERIES_2027: SerieConfig[] = [
  {
    id: 'integral',
    nome: 'Integral',
    detalhe: 'Almoço cortesia',
    segmento: 'Período Estendido',
    mensalidadeBase: 2195.00,
    anuidadeBase: 26340.00,
    anuidadeAutomatica: true,
    taxaMaterial: 480.00,
    taxaMaterialDesc: 'Taxa de Material (anual)',
    materiaisSugeridosIds: ['mat-n1'],
    keywordsAutoDetect: ['integral'],
    temaCard: 'integral',
    ordem: 1,
    ativo: true,
  },
  {
    id: 'intermediario',
    nome: 'Intermediário',
    detalhe: 'Almoço cortesia',
    segmento: 'Período Estendido',
    mensalidadeBase: 1895.00,
    anuidadeBase: 22740.00,
    anuidadeAutomatica: true,
    taxaMaterial: 480.00,
    taxaMaterialDesc: 'Taxa de Material (anual)',
    materiaisSugeridosIds: ['mat-n1'],
    keywordsAutoDetect: ['intermed'],
    temaCard: 'intermediario',
    ordem: 2,
    ativo: true,
  },
  {
    id: 'villa-baby-n1',
    nome: 'Nível 1/Nivel 2 (Meio Período)',
    detalhe: '',
    segmento: 'Villa Baby',
    mensalidadeBase: 1395.00,
    anuidadeBase: 16740.00,
    anuidadeAutomatica: true,
    taxaMaterial: 480.00,
    taxaMaterialDesc: 'Taxa N1 (R$ 480) ou Livros N2 (R$ 600)',
    materiaisSugeridosIds: ['mat-n1'],
    keywordsAutoDetect: ['n1', 'n2', 'maternal', 'berçario', 'bercario', 'baby', 'berçário', 'nível 1', 'nível 2'],
    temaCard: 'padrao',
    ordem: 3,
    ativo: true,
  },
  {
    id: 'ed-infantil',
    nome: 'Nível 3 ao Nível 5 (Meio Período)',
    detalhe: '',
    segmento: 'Educação Infantil',
    mensalidadeBase: 1230.00,
    anuidadeBase: 14760.00,
    anuidadeAutomatica: true,
    taxaMaterial: 1365.00,
    taxaMaterialDesc: 'Livros didáticos + LIV (Nível 3 ao Nível 5)',
    materiaisSugeridosIds: ['mat-n3-n5'],
    keywordsAutoDetect: ['infantil', 'n3', 'n4', 'n5', 'nível 3', 'nível 4', 'nível 5'],
    temaCard: 'padrao',
    ordem: 4,
    ativo: true,
  },
  {
    id: 'fund-1',
    nome: '1º ao 5º ano (Meio Período)',
    detalhe: '',
    segmento: 'Fundamental I',
    mensalidadeBase: 1230.00,
    anuidadeBase: 14760.00,
    anuidadeAutomatica: true,
    taxaMaterial: 1665.00,
    taxaMaterialDesc: 'Livros didáticos + LIV (1º ao 5º ano)',
    materiaisSugeridosIds: ['mat-fund1'],
    keywordsAutoDetect: ['1º', '2º', '3º', '4º', '5º', '1o', '2o', '3o', '4o', '5o', 'fund 1', 'fundamental 1', 'fundamental i'],
    temaCard: 'padrao',
    ordem: 5,
    ativo: true,
  },
  {
    id: 'fund-2',
    nome: '6º ao 9º ano (Meio Período)',
    detalhe: '',
    segmento: 'Fundamental II',
    mensalidadeBase: 1330.00,
    anuidadeBase: 15960.00,
    anuidadeAutomatica: true,
    taxaMaterial: 1985.00,
    taxaMaterialDesc: 'Apostilas (6º ao 9º ano)',
    materiaisSugeridosIds: ['mat-fund2'],
    keywordsAutoDetect: ['6º', '7º', '8º', '9º', '6o', '7o', '8o', '9o', 'fund 2', 'fundamental 2', 'fundamental ii'],
    temaCard: 'padrao',
    ordem: 6,
    ativo: true,
  },
  {
    id: 'em-1-2',
    nome: 'Ensino Médio 1ª e 2ª séries',
    detalhe: '',
    segmento: 'Ensino Médio',
    mensalidadeBase: 1545.00,
    anuidadeBase: 18540.00,
    anuidadeAutomatica: true,
    taxaMaterial: 2150.00,
    taxaMaterialDesc: 'Apostilas (1ª a 3ª série - Ensino Médio)',
    materiaisSugeridosIds: ['mat-medio'],
    keywordsAutoDetect: ['1ª série', '1a serie', '1º em', '1º médio', '2ª série', '2a serie', '2º em', '2º médio', '1ª e 2ª', '1a e 2a', 'médio', 'medio'],
    temaCard: 'padrao',
    ordem: 7,
    ativo: true,
  },
  {
    id: 'em-3',
    nome: 'Ensino Médio 3ª série',
    detalhe: '',
    segmento: 'Ensino Médio',
    mensalidadeBase: 1625.00,
    anuidadeBase: 19500.00,
    anuidadeAutomatica: true,
    taxaMaterial: 2150.00,
    taxaMaterialDesc: 'Apostilas (1ª a 3ª série - Ensino Médio)',
    materiaisSugeridosIds: ['mat-medio'],
    keywordsAutoDetect: ['3ª série', '3a serie', 'terceir', '3º em', '3º médio', 'vestibular'],
    temaCard: 'padrao',
    ordem: 8,
    ativo: true,
  }
]

export const DEFAULT_CONVENIOS_2027: ConvenioConfig[] = [
  { id: 'conv-func-pub', nome: 'Funcionário público', desconto: 11, desc: 'Servidores municipais, estaduais e federais', ativo: true },
  { id: 'conv-sebrae', nome: 'Sebrae', desconto: 11, desc: 'Colaboradores e dependentes Sebrae', ativo: true },
  { id: 'conv-tendencia', nome: 'Tendência', desconto: 11, desc: 'Parceria corporativa Tendência', ativo: true },
  { id: 'conv-brasil-telecom', nome: 'Brasil Telecom / Oi', desconto: 11, desc: 'Convênio corporativo de telecomunicações', ativo: true },
  { id: 'conv-forcas-armadas', nome: 'Forças Armadas em geral', desconto: 11, desc: 'Exército, Marinha e Aeronáutica', ativo: true },
  { id: 'conv-irmaos-2', nome: 'Irmãos / Familiar (2º filho)', desconto: 10, desc: 'Desconto a partir do segundo filho matriculado', ativo: true },
  { id: 'conv-irmaos-3', nome: 'Irmãos / Familiar (3º filho+)', desconto: 15, desc: 'Desconto a partir do terceiro filho matriculado', ativo: true },
]

export const DEFAULT_DESCONTOS_ATALHOS_2027: DescontoAtalhoConfig[] = [
  { id: 'desc-0', val: 0, label: '0% (Integral)', isConvenio: false },
  { id: 'desc-5', val: 5, label: '5%', isConvenio: false },
  { id: 'desc-8', val: 8, label: '8%', isConvenio: false },
  { id: 'desc-10', val: 10, label: '10%', isConvenio: false },
  { id: 'desc-11', val: 11, label: '11% (Convênio)', isConvenio: true },
  { id: 'desc-13', val: 13, label: '13%', isConvenio: false },
  { id: 'desc-15', val: 15, label: '15% (Máx Padrão)', isConvenio: false },
  { id: 'desc-20', val: 20, label: '20% (Bolsa)', isConvenio: false },
]

export const DEFAULT_GRADE_COLUNAS_2027: GradeDescontoColunaConfig[] = [
  { id: 'grade-5', pct: 5, label: '5% DESC.', destaqueConvenio: false },
  { id: 'grade-8', pct: 8, label: '8% DESC.', destaqueConvenio: false },
  { id: 'grade-10', pct: 10, label: '10% DESC.', destaqueConvenio: false },
  { id: 'grade-11', pct: 11, label: '11% CONVÊNIO', destaqueConvenio: true, badgeTexto: 'Parceiros' },
  { id: 'grade-13', pct: 13, label: '13% DESC.', destaqueConvenio: false },
  { id: 'grade-15', pct: 15, label: '15% DESC.', destaqueConvenio: false },
]

export const DEFAULT_CAMPANHA_ETAPAS_2027: CampanhaEtapaConfig[] = [
  {
    id: 'etapa-outubro',
    mes: 'Outubro',
    labelProposta: 'Outubro',
    mesCalendario: 9,
    tag: 'Campanha de Ouro',
    aVistaPct: 20,
    parceladoPct: 15,
    maxParcelas: 5,
    destaque: 'Até 20% OFF',
    descricao: '20% à vista ou 15% em até 5x',
    corTema: 'emerald',
    ordem: 1,
    ativo: true,
  },
  {
    id: 'etapa-novembro',
    mes: 'Novembro',
    labelProposta: 'Novembro',
    mesCalendario: 10,
    tag: 'Condição Especial',
    aVistaPct: 15,
    parceladoPct: 10,
    maxParcelas: 5,
    destaque: 'Até 15% OFF',
    descricao: '15% à vista ou 10% em até 5x',
    corTema: 'blue',
    ordem: 2,
    ativo: true,
  },
  {
    id: 'etapa-dezembro',
    mes: 'Dezembro',
    labelProposta: 'Dezembro',
    mesCalendario: 11,
    tag: 'Última Chance',
    aVistaPct: 10,
    parceladoPct: 5,
    maxParcelas: 5,
    destaque: 'Até 10% OFF',
    descricao: '10% à vista ou 5% em até 5x',
    corTema: 'amber',
    ordem: 3,
    ativo: true,
  },
  {
    id: 'etapa-regular',
    mes: 'Regular',
    labelProposta: 'A partir de Jan',
    mesCalendario: null,
    tag: 'Tabela Padrão',
    aVistaPct: 0,
    parceladoPct: 0,
    maxParcelas: 1,
    destaque: 'Sem desconto',
    descricao: 'Valor integral',
    corTema: 'slate',
    ordem: 4,
    ativo: true,
  },
]

export const DEFAULT_MATERIAIS_2027: MaterialConfig[] = [
  { id: 'mat-n1', nome: 'Taxa de Material (Nível 1)', segmento: 'Nível 1 - Villa Baby', valor: 480.00, tipo: 'anual', ativo: true },
  { id: 'mat-n2', nome: 'Livros didáticos (Nível 2)', segmento: 'Nível 2 - Villa Baby', valor: 600.00, tipo: 'anual', ativo: true },
  { id: 'mat-n3-n5', nome: 'Livros didáticos + LIV (Nível 3 ao Nível 5)', segmento: 'Nível 3 ao Nível 5 (Educação Infantil)', valor: 1365.00, tipo: 'anual', ativo: true },
  { id: 'mat-fund1', nome: 'Livros didáticos + LIV (1º ao 5º ano)', segmento: '1º ao 5º ano (Ensino Fundamental I)', valor: 1665.00, tipo: 'anual', ativo: true },
  { id: 'mat-fund2', nome: 'Apostilas (6º ao 9º ano)', segmento: '6º ao 9º ano (Ensino Fundamental II)', valor: 1985.00, tipo: 'anual', ativo: true },
  { id: 'mat-medio', nome: 'Apostilas (1ª a 3ª série - Ensino Médio)', segmento: 'Ensino Médio (1ª a 3ª série)', valor: 2150.00, tipo: 'anual', ativo: true },
]

export const DEFAULT_SERVICOS_2027: ServicosAnoConfig = {
  maxParcelasMaterial: 10,
  materiais: DEFAULT_MATERIAIS_2027,
  diarias: [
    { id: 'diaria-almoco', nome: 'Com Almoço', valor: 100.00, ativo: true },
    { id: 'diaria-sem-almoco', nome: 'Sem Almoço', valor: 75.00, ativo: true },
  ],
  dp: {
    ativo: true,
    valorPorMateria: 300.00,
    maxMaterias: 3,
    descricao: 'Do 7º ano EF à 2ª série EM (até 3 disciplinas)',
  },
  extracurriculares: {
    ativo: true,
    valorMensal: 180.00,
    frequenciaTexto: '2 aulas por semana',
    observacao: 'Horários no início do ano',
    modalidades: ['Ballet', 'Jazz', 'Futsal', 'Ginástica Rítmica'],
  },
  idadesCorte: {
    dataCorteTexto: '31/03/2027',
    itens: [
      { id: 'id-n2', nivel: 'Nível II', idade: '2 anos' },
      { id: 'id-n3', nivel: 'Nível III', idade: '3 anos' },
      { id: 'id-n4', nivel: 'Nível IV', idade: '4 anos' },
      { id: 'id-n5', nivel: 'Nível V', idade: '5 anos' },
    ],
  },
}

export const DEFAULT_AMPLIACAO_2027: SegmentoTurnoData[] = [
  {
    id: 'villa-baby',
    segmento: 'Villa Baby',
    subtitulo: 'Berçário, N1 e N2',
    iconType: 'baby',
    meioPeriodoBase: 1395.00,
    doisDias: {
      intermediario: { adicional: 250.00, totalMensal: 1645.00 },
      integral: { adicional: 400.00, totalMensal: 1795.00 },
    },
    tresDias: {
      intermediario: { adicional: 400.00, totalMensal: 1795.00 },
      integral: { adicional: 600.00, totalMensal: 1995.00 },
    },
  },
  {
    id: 'ed-infantil',
    segmento: 'Educação Infantil',
    subtitulo: 'N3 ao N5',
    iconType: 'infantil',
    meioPeriodoBase: 1230.00,
    doisDias: {
      intermediario: { adicional: 350.00, totalMensal: 1580.00 },
      integral: { adicional: 500.00, totalMensal: 1730.00 },
    },
    tresDias: {
      intermediario: { adicional: 500.00, totalMensal: 1730.00 },
      integral: { adicional: 700.00, totalMensal: 1930.00 },
    },
  },
  {
    id: 'fund-1',
    segmento: 'Fundamental I',
    subtitulo: '1º ao 5º ano',
    iconType: 'fund1',
    meioPeriodoBase: 1230.00,
    doisDias: {
      intermediario: { adicional: 350.00, totalMensal: 1580.00 },
      integral: { adicional: 500.00, totalMensal: 1730.00 },
    },
    tresDias: {
      intermediario: { adicional: 500.00, totalMensal: 1730.00 },
      integral: { adicional: 700.00, totalMensal: 1930.00 },
    },
  },
  {
    id: 'fund-2',
    segmento: 'Fundamental II',
    subtitulo: '6º ao 9º ano',
    iconType: 'fund2',
    meioPeriodoBase: 1330.00,
    doisDias: {
      intermediario: { adicional: 300.00, totalMensal: 1630.00 },
      integral: { adicional: 550.00, totalMensal: 1880.00 },
    },
    tresDias: {
      intermediario: { adicional: 550.00, totalMensal: 1880.00 },
      integral: { adicional: 700.00, totalMensal: 2030.00 },
    },
  },
]

export const CAMPANHA_TEMAS: Record<
  CampanhaCorTema,
  { corBg: string; corBorder: string; corText: string; badgeBg: string; badgeText: string }
> = {
  emerald: { corBg: '#ecfdf5', corBorder: '#a7f3d0', corText: '#065f46', badgeBg: 'rgba(236, 253, 245, 0.5)', badgeText: '#047857' },
  blue: { corBg: '#eff6ff', corBorder: '#bfdbfe', corText: '#1e40af', badgeBg: 'rgba(239, 246, 255, 0.5)', badgeText: '#1d4ed8' },
  amber: { corBg: '#fffbeb', corBorder: '#fde68a', corText: '#92400e', badgeBg: 'rgba(255, 251, 235, 0.5)', badgeText: '#b45309' },
  slate: { corBg: '#f8fafc', corBorder: '#e2e8f0', corText: '#475569', badgeBg: '#f8fafc', badgeText: '#475569' },
}

export function deepClone<T>(obj: T): T {
  return JSON.parse(JSON.stringify(obj))
}

export function buildDefaultConfig2027(
  existingTemplates?: ValoresWhatsAppTemplate[],
  updatedBy?: string
): ValoresAnoConfig {
  const templates =
    Array.isArray(existingTemplates) && existingTemplates.length > 0
      ? deepClone(existingTemplates)
      : deepClone(DEFAULT_VALORES_TEMPLATES)

  return {
    id: '2027',
    ano: '2027',
    atualizadoEm: new Date().toISOString(),
    atualizadoPor: updatedBy || 'Sistema (Padrão Oficial)',
    proposta: {
      nomeInstituicao: 'Colégio Impacto',
      subtituloProposta: 'Orçamento Comercial',
      seloProposta: 'Proposta Oficial',
      observacaoTabelaMatriculas: 'COMO LER A TABELA: Anuidade = 12 mensalidades. Descontos sobre uma mensalidade, usada como base da matrícula.',
      observacaoGradeMensalidades: 'Cada percentual é aplicado separadamente sobre a mensalidade original. Valores válidos para pagamento até o vencimento.',
    },
    series: deepClone(DEFAULT_SERIES_2027),
    descontos: {
      maxSliderPct: 50,
      atalhos: deepClone(DEFAULT_DESCONTOS_ATALHOS_2027),
      gradeColunas: deepClone(DEFAULT_GRADE_COLUNAS_2027),
      convenios: deepClone(DEFAULT_CONVENIOS_2027),
    },
    campanha: {
      nomeCampanha: 'Campanha de Matrícula Antecipada',
      maxParcelasGeral: 5,
      desmarcarMesesPassados: true,
      etapas: deepClone(DEFAULT_CAMPANHA_ETAPAS_2027),
    },
    servicos: deepClone(DEFAULT_SERVICOS_2027),
    ampliacaoPeriodo: deepClone(DEFAULT_AMPLIACAO_2027),
    templatesWhatsApp: templates,
  }
}

export function buildEmptyAnoConfig(ano: string, updatedBy?: string): ValoresAnoConfig {
  return {
    id: String(ano),
    ano: String(ano),
    atualizadoEm: new Date().toISOString(),
    atualizadoPor: updatedBy || 'Administrador',
    proposta: {
      nomeInstituicao: 'Colégio Impacto',
      subtituloProposta: 'Orçamento Comercial',
      seloProposta: 'Proposta Oficial',
      observacaoTabelaMatriculas: 'COMO LER A TABELA: Anuidade = 12 mensalidades. Descontos sobre uma mensalidade, usada como base da matrícula.',
      observacaoGradeMensalidades: 'Cada percentual é aplicado separadamente sobre a mensalidade original. Valores válidos para pagamento até o vencimento.',
    },
    series: [],
    descontos: {
      maxSliderPct: 50,
      atalhos: deepClone(DEFAULT_DESCONTOS_ATALHOS_2027),
      gradeColunas: deepClone(DEFAULT_GRADE_COLUNAS_2027),
      convenios: [],
    },
    campanha: {
      nomeCampanha: 'Campanha de Matrícula Antecipada',
      maxParcelasGeral: 5,
      desmarcarMesesPassados: true,
      etapas: deepClone(DEFAULT_CAMPANHA_ETAPAS_2027),
    },
    servicos: {
      maxParcelasMaterial: 10,
      materiais: [],
      diarias: [
        { id: 'diaria-almoco', nome: 'Com Almoço', valor: 0, ativo: true },
        { id: 'diaria-sem-almoco', nome: 'Sem Almoço', valor: 0, ativo: true },
      ],
      dp: {
        ativo: true,
        valorPorMateria: 300,
        maxMaterias: 3,
        descricao: 'Dependência curricular',
      },
      extracurriculares: {
        ativo: true,
        valorMensal: 0,
        frequenciaTexto: '2 aulas por semana',
        observacao: 'Horários no início do ano',
        modalidades: [],
      },
      idadesCorte: {
        dataCorteTexto: `31/03/${ano}`,
        itens: [
          { id: 'id-n2', nivel: 'Nível II', idade: '2 anos' },
          { id: 'id-n3', nivel: 'Nível III', idade: '3 anos' },
          { id: 'id-n4', nivel: 'Nível IV', idade: '4 anos' },
          { id: 'id-n5', nivel: 'Nível V', idade: '5 anos' },
        ],
      },
    },
    ampliacaoPeriodo: [],
    templatesWhatsApp: [
      {
        id: `tpl-padrao-${ano}`,
        titulo: `PROPOSTA NOVOS ALUNOS (${ano})`,
        descricao: 'Orçamento padrão do ano letivo.',
        conteudo: `🏫 *COLÉGIO IMPACTO • ANO LETIVO ${ano}*
📋 *Proposta de Matrícula & Valores*

Olá, {{responsavel}}! Tudo bem?
Seguem as informações e valores para {{aluno}} ({{series}}):

💰 *Mensalidade:* {{mensalidade}}
🎁 *Matrícula:* {{matricula}}

Estamos à inteira disposição para agendar uma visita guiada!
📍 *Colégio Impacto* – Educação que transforma! ✨`,
      },
    ],
  }
}

export function replaceYearText(text: string, fromYear: string, toYear: string): string {
  if (!text || !fromYear || !toYear || fromYear === toYear) return text
  const escaped = fromYear.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const regex = new RegExp(`\\b${escaped}\\b`, 'g')
  return text.replace(regex, toYear)
}

export function cloneConfigFromYear(
  source: ValoresAnoConfig,
  targetAno: string,
  currentTarget: ValoresAnoConfig | null,
  options: {
    sections: Record<CloneSectionKey, boolean>
    replaceYearRefs: boolean
    templateMergeMode: 'replace' | 'append'
    updatedBy?: string
  }
): ValoresAnoConfig {
  const base = currentTarget ? deepClone(currentTarget) : buildEmptyAnoConfig(targetAno, options.updatedBy)
  const fromAno = String(source.ano)
  const toAno = String(targetAno)
  const maybeReplace = (txt: string) => (options.replaceYearRefs ? replaceYearText(txt, fromAno, toAno) : txt)

  if (options.sections.series) {
    base.series = deepClone(source.series).map((s, idx) => ({
      ...s,
      detalhe: s.detalhe ? maybeReplace(s.detalhe) : '',
      taxaMaterialDesc: s.taxaMaterialDesc ? maybeReplace(s.taxaMaterialDesc) : '',
      ordem: typeof s.ordem === 'number' ? s.ordem : idx + 1,
    }))
  }

  if (options.sections.descontos) {
    base.descontos = deepClone(source.descontos)
  }

  if (options.sections.campanha) {
    base.campanha = {
      ...deepClone(source.campanha),
      nomeCampanha: maybeReplace(source.campanha.nomeCampanha),
    }
  }

  if (options.sections.servicos) {
    const clonedServ = deepClone(source.servicos)
    clonedServ.idadesCorte = {
      dataCorteTexto: maybeReplace(clonedServ.idadesCorte.dataCorteTexto),
      itens: clonedServ.idadesCorte.itens.map(item => ({
        ...item,
        obs: item.obs ? maybeReplace(item.obs) : undefined,
      })),
    }
    clonedServ.dp.descricao = maybeReplace(clonedServ.dp.descricao)
    clonedServ.extracurriculares.observacao = maybeReplace(clonedServ.extracurriculares.observacao)
    base.servicos = clonedServ
  }

  if (options.sections.ampliacaoPeriodo) {
    base.ampliacaoPeriodo = deepClone(source.ampliacaoPeriodo)
  }

  if (options.sections.proposta) {
    const clonedProp = deepClone(source.proposta)
    clonedProp.observacaoTabelaMatriculas = maybeReplace(clonedProp.observacaoTabelaMatriculas)
    clonedProp.observacaoGradeMensalidades = maybeReplace(clonedProp.observacaoGradeMensalidades)
    base.proposta = clonedProp
  }

  if (options.sections.templatesWhatsApp) {
    const clonedTemplates = deepClone(source.templatesWhatsApp).map((tpl, idx) => ({
      ...tpl,
      id:
        options.templateMergeMode === 'append'
          ? `${tpl.id}-imp-${Date.now()}-${idx}`
          : tpl.id,
      titulo: maybeReplace(tpl.titulo),
      descricao: tpl.descricao ? maybeReplace(tpl.descricao) : undefined,
      conteudo: maybeReplace(tpl.conteudo),
    }))

    if (options.templateMergeMode === 'append') {
      base.templatesWhatsApp = [...base.templatesWhatsApp, ...clonedTemplates]
    } else {
      base.templatesWhatsApp = clonedTemplates
    }
  }

  base.id = toAno
  base.ano = toAno
  base.atualizadoEm = new Date().toISOString()
  base.atualizadoPor = options.updatedBy || base.atualizadoPor
  return base
}

/**
 * Resolve quais etapas da campanha devem iniciar selecionadas e qual é a referência ativa.
 * Mantém a regra de negócio:
 * - Em Novembro: Outubro (mês 9) não vem selecionado; Novembro vem como referência.
 * - Em Dezembro: Outubro e Novembro não vêm selecionados; Dezembro vem como referência.
 * - Em Janeiro em diante (ou ano posterior ao da campanha): apenas etapas sem expiração (Regular) vêm selecionadas.
 * - Até Outubro ou se `desmarcarMesesPassados` for false: todas as etapas ativas vêm selecionadas.
 */
export function resolveCampanhaDefaultMeses(
  anoLetivoStr: string | number,
  etapas: CampanhaEtapaConfig[],
  desmarcarMesesPassados: boolean = true
): { selectedMeses: string[]; selectedMesReferencia: string } {
  const activeEtapas = [...(etapas || [])]
    .filter(e => e.ativo !== false)
    .sort((a, b) => a.ordem - b.ordem)

  if (activeEtapas.length === 0) {
    return { selectedMeses: ['Regular'], selectedMesReferencia: 'Regular' }
  }

  const allMeses = activeEtapas.map(e => e.mes)

  if (!desmarcarMesesPassados) {
    return { selectedMeses: allMeses, selectedMesReferencia: allMeses[0] }
  }

  const now = new Date()
  const currentYear = now.getFullYear()
  const currentMonth = now.getMonth() // 0=Jan .. 9=Out, 10=Nov, 11=Dez
  const targetYear = Number(anoLetivoStr) || currentYear + 1
  const campaignYear = targetYear - 1

  if (currentYear < campaignYear) {
    return { selectedMeses: allMeses, selectedMesReferencia: allMeses[0] }
  }

  if (currentYear > campaignYear) {
    const regularEtapas = activeEtapas.filter(e => e.mesCalendario === null || e.mesCalendario === undefined)
    const chosen = regularEtapas.length > 0 ? regularEtapas.map(e => e.mes) : [allMeses[allMeses.length - 1]]
    return { selectedMeses: chosen, selectedMesReferencia: chosen[0] }
  }

  // Estamos exatamente no ano da campanha (ex: 2026 para ano letivo 2027)
  if (currentMonth <= 9) {
    return { selectedMeses: allMeses, selectedMesReferencia: allMeses[0] }
  }

  const vigentes = activeEtapas.filter(
    e => e.mesCalendario === null || e.mesCalendario === undefined || e.mesCalendario >= currentMonth
  )
  const chosen = vigentes.length > 0 ? vigentes.map(e => e.mes) : [allMeses[allMeses.length - 1]]
  return { selectedMeses: chosen, selectedMesReferencia: chosen[0] }
}

export function interpolateWhatsAppTemplate(
  conteudo: string,
  vars: {
    ano: string
    aluno?: string
    responsavel?: string
    series?: string
    mensalidade?: string
    matricula?: string
  }
): string {
  if (!conteudo || !conteudo.includes('{{')) return conteudo
  return conteudo
    .replace(/\{\{\s*ano\s*\}\}/gi, vars.ano || '')
    .replace(/\{\{\s*aluno\s*\}\}/gi, vars.aluno?.trim() || 'seu filho(a)')
    .replace(/\{\{\s*responsavel\s*\}\}/gi, vars.responsavel?.trim() || '')
    .replace(/\{\{\s*series\s*\}\}/gi, vars.series?.trim() || '')
    .replace(/\{\{\s*mensalidade\s*\}\}/gi, vars.mensalidade?.trim() || '')
    .replace(/\{\{\s*matricula\s*\}\}/gi, vars.matricula?.trim() || '')
}

export function getDefaultMaterialIdsForSeriesDynamic(
  series: SerieConfig[],
  materiais: MaterialConfig[]
): string[] {
  const activeMatIds = new Set(materiais.filter(m => m.ativo !== false).map(m => m.id))
  const ids: string[] = []

  for (const s of series) {
    if (Array.isArray(s.materiaisSugeridosIds) && s.materiaisSugeridosIds.length > 0) {
      for (const mId of s.materiaisSugeridosIds) {
        if (activeMatIds.has(mId) && !ids.includes(mId)) {
          ids.push(mId)
        }
      }
      continue
    }

    // Fallback inteligente por ID legado
    if ((s.id === 'villa-baby-n1' || s.id === 'villa-baby-n2' || s.id === 'integral' || s.id === 'intermediario') && activeMatIds.has('mat-n1')) {
      if (!ids.includes('mat-n1')) ids.push('mat-n1')
    } else if (s.id === 'ed-infantil' && activeMatIds.has('mat-n3-n5')) {
      if (!ids.includes('mat-n3-n5')) ids.push('mat-n3-n5')
    } else if (s.id === 'fund-1' && activeMatIds.has('mat-fund1')) {
      if (!ids.includes('mat-fund1')) ids.push('mat-fund1')
    } else if (s.id === 'fund-2' && activeMatIds.has('mat-fund2')) {
      if (!ids.includes('mat-fund2')) ids.push('mat-fund2')
    } else if ((s.id === 'em-1-2' || s.id === 'em-3') && activeMatIds.has('mat-medio')) {
      if (!ids.includes('mat-medio')) ids.push('mat-medio')
    }
  }

  if (ids.length > 0) return ids
  const firstActive = materiais.find(m => m.ativo !== false)
  return firstActive ? [firstActive.id] : []
}
