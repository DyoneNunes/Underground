/**
 * Text of the admin manual. Names between ** are the exact labels shown on screen:
 * when a button or field is renamed in the admin, rename it here too.
 */

export type ManualTarget =
  | 'products'
  | 'services'
  | 'professionals'
  | 'tools'
  | 'template'
  | 'appointments'
  | 'schedule'
  | 'music'
  | 'events'
  | 'hero'
  | 'contact'
  | 'radio'
  | 'brand';

/** super: general admin only. store / studio: only for who manages that kind of unit. */
export type ManualAudience = 'super' | 'store' | 'studio';

export interface ManualTopic {
  id: string;
  title: string;
  audience?: ManualAudience;
  intro?: string;
  steps?: string[];
  points?: string[];
  warning?: string;
  target?: ManualTarget;
}

export interface ManualChapter {
  id: string;
  title: string;
  summary: string;
  audience?: ManualAudience;
  topics: ManualTopic[];
}

export const MANUAL_CHAPTERS: ManualChapter[] = [
  {
    id: 'comece',
    title: 'Comece por aqui',
    summary: 'Como o painel funciona e o que fazer primeiro.',
    topics: [
      {
        id: 'como-funciona',
        title: 'Como o painel funciona',
        intro:
          'O site é dividido em unidades: a loja e cada estúdio têm sua própria página. Você escolhe a unidade e depois a tela que quer mudar.',
        steps: [
          'No menu, em **Unidade / Site Ativo**, escolha a unidade que vai editar.',
          'Clique na tela desejada, como **Eventos** ou **Contato & Mapa**.',
          'Faça a mudança e salve.',
          'Clique em **Abrir site público** para ver como ficou. Se a página já estava aberta, recarregue.',
        ],
        warning:
          'Confira sempre qual unidade está escolhida: o nome dela aparece no topo da tela. O que você cadastra vale só para ela.',
      },
      {
        id: 'primeiros-passos-loja',
        title: 'Deixar a loja pronta para vender',
        audience: 'store',
        steps: [
          'Escolha a **Loja Underground** em **Unidade / Site Ativo**.',
          'Em **Contato & Mapa**, cadastre o WhatsApp que vai receber os pedidos e o endereço de retirada.',
          'Em **Produtos da Loja**, cadastre as peças com foto, preço e tamanhos.',
          'Abra a loja no celular, coloque uma peça na mochila e siga até a mensagem do WhatsApp para testar.',
        ],
        warning:
          'Sem WhatsApp cadastrado, os pedidos ficam pausados. Sem nenhum produto ativo, a loja mostra uma camiseta de demonstração.',
        target: 'contact',
      },
      {
        id: 'primeiros-passos-estudio',
        title: 'Deixar a página do estúdio pronta',
        audience: 'studio',
        steps: [
          'Em **Contato & Mapa**, cadastre WhatsApp, endereço e Instagram.',
          'Em **Template & Acesso**, confira o título, o subtítulo e a cor.',
          'Em **Hero & Carrossel**, envie a foto de capa.',
          'Em **Serviços / Produtos** e **Equipe / Artistas**, cadastre o que o estúdio faz e quem atende.',
          'Em **Horários de Atendimento**, defina os dias e horários de cada profissional.',
          'Em **Seções & Fundos**, deixe na página só as partes que você vai usar.',
        ],
        warning:
          'Cadastre o WhatsApp antes de divulgar. Sem ele, os botões de contato do estúdio abrem um número de exemplo.',
        target: 'contact',
      },
    ],
  },
  {
    id: 'basico',
    title: 'Tarefas do dia a dia',
    summary: 'Cadastrar, editar, esconder e excluir funciona igual em quase todas as telas.',
    topics: [
      {
        id: 'cadastrar',
        title: 'Cadastrar algo novo',
        steps: [
          'Abra a tela do que vai cadastrar.',
          'Clique em **Adicionar Novo**, no topo.',
          'Preencha os campos. Os que têm * são obrigatórios.',
          'Clique em **Cadastrar**.',
        ],
      },
      {
        id: 'editar',
        title: 'Editar um item',
        steps: [
          'Encontre o item na lista e clique no **lápis**.',
          'Mude o que precisar. Para manter a foto atual, não escolha outro arquivo.',
          'Salve.',
        ],
      },
      {
        id: 'esconder',
        title: 'Esconder do site sem apagar',
        intro:
          'Clique no selo **Ativo** na coluna Status: ele vira **Inativo** e o item some do site. Clique de novo para ele voltar.',
        points: ['Prefira esconder a excluir quando existir chance de usar o item de novo.'],
      },
      {
        id: 'ordem',
        title: 'Mudar a ordem dos itens',
        intro:
          'Nas telas com o campo **Ordem**, os números menores aparecem primeiro: 0, depois 1, depois 2.',
      },
      {
        id: 'excluir',
        title: 'Excluir um item',
        intro: 'Clique na **lixeira** e confirme.',
        warning: 'A exclusão não pode ser desfeita pelo painel.',
      },
      {
        id: 'fotos',
        title: 'Fotos: formatos e tamanhos',
        points: [
          'Use JPG, PNG, WebP ou GIF, com até 10 MB.',
          'Fotos HEIC, comuns no iPhone, não são aceitas. Converta para JPG antes.',
          'Para capas e fundos, prefira fotos deitadas e com boa resolução.',
        ],
      },
    ],
  },
  {
    id: 'loja',
    title: 'Loja e produtos',
    summary: 'Peças, fotos, preço, estoque, 3D e pedidos.',
    audience: 'store',
    topics: [
      {
        id: 'produto-novo',
        title: 'Cadastrar uma peça',
        steps: [
          'Em **Produtos da Loja**, clique em **Adicionar Novo**.',
          'Escreva o nome e escolha a **Modelagem da Peça**: camiseta, moletom, jaqueta, boné, calça ou shape.',
          'Preencha o preço e escolha a categoria.',
          'Escreva os tamanhos separados por vírgula, por exemplo: P, M, G, GG.',
          'Escolha a **Cor Base da Peça** e a cor dos detalhes, parecidas com as da peça real.',
          'Envie a foto da frente e, se tiver, a das costas.',
          'Gire a prévia para conferir e clique em **Cadastrar**.',
        ],
        target: 'products',
      },
      {
        id: 'produto-foto',
        title: 'Tirar uma boa foto da peça',
        points: [
          'Fotografe só a peça, sem ninguém vestindo.',
          'Deixe a peça aberta e esticada sobre um fundo liso, ou no cabide.',
          'Afaste as mangas do corpo da peça.',
          'Use luz clara e por igual, sem sombra forte.',
          'Tire uma foto de frente e outra de costas, na mesma distância.',
        ],
        warning:
          'O painel confere a foto. Se encontrar uma pessoa nela, não deixa salvar e pede para trocar.',
        target: 'products',
      },
      {
        id: 'produto-frase',
        title: 'Mudar a frase ao lado do preço',
        intro: 'É o texto como “ou até 3x sem juros no PIX / WhatsApp”. Cada peça tem a sua.',
        steps: [
          'Edite a peça e encontre o campo **Frase ao lado do preço**.',
          'Escreva a nova frase, com até 120 letras. Deixe vazio para não mostrar nada.',
          'Salve.',
        ],
        target: 'products',
      },
      {
        id: 'produto-estoque',
        title: 'Marcar como esgotado ou destacar',
        points: [
          'Esgotou: edite a peça e desmarque **Peça disponível em estoque**. Ela continua na loja, mas não pode ser comprada.',
          'Destaque: marque **Destacar na Vitrine Principal**. As peças destacadas aparecem primeiro.',
          'Para tirar a peça da loja, clique no selo **Ativo** na lista.',
        ],
        warning: 'O estoque não baixa sozinho. Depois de vender a última unidade, marque como esgotada.',
        target: 'products',
      },
      {
        id: 'pedidos',
        title: 'Como chegam os pedidos',
        steps: [
          'O cliente escolhe peça e tamanho e coloca na mochila.',
          'Ele informa o nome e escolhe entrega, com endereço, ou retirada na loja.',
          'O WhatsApp abre com o pedido pronto: nome, endereço, peças, tamanhos, quantidades e total.',
          'O cliente envia a mensagem, e você combina pagamento e frete na conversa.',
        ],
        warning:
          'Os pedidos ficam só no WhatsApp: não aparecem neste painel. O site não cobra o cliente, e o total não inclui frete.',
      },
      {
        id: 'provador',
        title: 'Como funciona o provador',
        intro:
          'O cliente clica em **Provar**, tira ou envia uma foto, e a peça é encaixada no corpo automaticamente. Você não precisa configurar nada.',
        points: [
          'Funciona melhor com uma pessoa só, de frente, com o corpo visível e boa luz.',
          'O cliente pode comparar com a foto original e baixar o resultado.',
          'A imagem é uma prévia do visual. Ela não confirma o tamanho certo.',
        ],
      },
      {
        id: 'peca-3d',
        title: 'O que significam os avisos de 3D',
        points: [
          '**GPU pronto**: a peça tem um modelo 3D feito a partir da foto.',
          '**Na fila GPU** ou **Renderizando na GPU**: o modelo está sendo feito. Pode sair da tela.',
          '**Falha GPU**: não deu certo. Clique na seta circular para tentar de novo ou troque a foto.',
          '**Aguardando geração**: ainda não há modelo. Clique na seta circular para gerar.',
          '**GPU não vinculada**: o servidor de 3D não está ligado a este site. A peça aparece no molde padrão, com a sua foto, e pode ser vendida normalmente.',
        ],
        target: 'products',
      },
      {
        id: 'loja-textos',
        title: 'Mudar textos, fotos e outros blocos da loja',
        points: [
          'Título, subtítulo, etiqueta e cor: em **Template & Acesso**.',
          'Fotos da galeria: em **Hero & Carrossel**. A loja mostra as três primeiras.',
          'Chamada do WhatsApp no fim da página: em **Seções & Fundos**, no cartão **Chamada Direta WhatsApp**.',
          'Eventos e músicas aparecem no fim da loja quando existe algum cadastrado.',
        ],
        warning:
          'A loja tem um layout próprio. Mudar a ordem ou o fundo em **Seções & Fundos** não altera a página dela, e serviços e equipe não aparecem nela.',
        target: 'template',
      },
    ],
  },
  {
    id: 'estudio',
    title: 'Página do estúdio',
    summary: 'Capa, serviços, equipe, eventos e a ordem da página.',
    audience: 'studio',
    topics: [
      {
        id: 'capa',
        title: 'Trocar a foto de capa',
        steps: [
          'Em **Hero & Carrossel**, clique em **Adicionar Novo**.',
          'Escolha a imagem e descreva a foto em **Texto Alternativo**.',
          'Defina a ordem e clique em **Cadastrar**.',
          'Deixe a capa antiga como **Inativo** ou exclua.',
        ],
        points: [
          'Com mais de uma foto ativa, elas passam sozinhas a cada 6 segundos.',
          'A primeira foto também aparece no cartão do estúdio na página inicial.',
        ],
        target: 'hero',
      },
      {
        id: 'servicos',
        title: 'Cadastrar serviços',
        intro:
          'Em **Serviços / Produtos**, cadastre nome, descrição, ordem e, se quiser, uma foto. Exemplo: “Blackwork” ou “Corte e barba”.',
        target: 'services',
      },
      {
        id: 'equipe',
        title: 'Cadastrar a equipe',
        intro:
          'Em **Equipe / Artistas**, cadastre nome, especialidade, biografia e foto. É essa lista que o cliente vê ao escolher com quem agendar.',
        target: 'professionals',
      },
      {
        id: 'eventos',
        title: 'Divulgar um evento',
        intro:
          'Em **Eventos**, cadastre título, data, local, descrição e o flyer. Depois que o evento passar, clique em **Ativo** para tirá-lo do site.',
        target: 'events',
      },
      {
        id: 'musicas',
        title: 'Colocar playlists e vídeos',
        steps: [
          'Em **Links de Música**, clique em **Adicionar Novo**.',
          'Escolha a plataforma: Spotify, YouTube, SoundCloud ou áudio direto.',
          'Cole o link completo, começando com https://, e cadastre.',
        ],
        points: ['Para mostrar um vídeo, publique no YouTube e cole o link aqui. O painel não recebe arquivos de vídeo.'],
        target: 'music',
      },
      {
        id: 'secoes',
        title: 'Escolher o que aparece na página e em que ordem',
        steps: [
          'Em **Seções & Fundos**, use as setas para subir ou descer cada parte.',
          'Clique em **Remover** para tirar uma parte ou em **Adicionar** para colocá-la de volta.',
          'Clique em **Salvar Seções e Ordem**.',
        ],
        points: [
          'Remover uma seção não apaga o que foi cadastrado nela.',
          'A imagem de fundo é salva assim que você envia, sem precisar clicar em salvar.',
        ],
        warning:
          'Se aparecer **Alterações não salvas**, salve antes de mudar de tela para não perder o que fez.',
        target: 'tools',
      },
      {
        id: 'whatsapp-card',
        title: 'Mudar a chamada do WhatsApp',
        intro:
          'Em **Seções & Fundos**, abra o cartão **Chamada Direta WhatsApp**. Ali você muda o título, a descrição e a mensagem que já vem escrita para o cliente. Depois clique em **Salvar Seções e Ordem**.',
        target: 'tools',
      },
    ],
  },
  {
    id: 'agenda',
    title: 'Agendamentos',
    summary: 'Definir horários, confirmar e cancelar.',
    audience: 'studio',
    topics: [
      {
        id: 'agenda-atender',
        title: 'Confirmar ou cancelar um horário',
        steps: [
          'Abra **Agendamentos**. Os novos aparecem como **Pendente**.',
          'Clique no **✓** para confirmar ou no **✕** para cancelar.',
          'Avise o cliente pelo telefone que aparece na lista.',
        ],
        points: ['Um horário cancelado volta a ficar livre para outro cliente.'],
        warning:
          'O painel não avisa você nem o cliente. Olhe esta tela todos os dias. Depois de confirmar ou cancelar, não dá para mudar a situação por aqui.',
        target: 'appointments',
      },
      {
        id: 'agenda-horarios',
        title: 'Definir dias e horários de atendimento',
        steps: [
          'Em **Horários de Atendimento**, escolha o profissional.',
          'Defina quanto dura cada atendimento.',
          'Marque os dias em que ele atende e preencha início e fim. Se houver almoço, clique em **Adicionar pausa**.',
          'Confira embaixo de cada dia os horários que o cliente vai ver e clique em **Salvar horários**.',
        ],
        points: [
          'Para repetir o mesmo horário, preencha um dia e clique em **Copiar para os dias marcados**.',
          'O cliente agenda a partir do dia seguinte. Horários já reservados somem da lista dele.',
          'Mudar os horários não altera nem cancela o que já foi agendado.',
        ],
        warning:
          'Sem horários salvos, o cliente vê “Profissional não atende neste dia”. Faça isso para cada pessoa da equipe. Folgas e feriados ainda não podem ser marcados por data.',
        target: 'schedule',
      },
    ],
  },
  {
    id: 'contato',
    title: 'Contato e mapa',
    summary: 'WhatsApp, endereço, redes e localização.',
    topics: [
      {
        id: 'contato-whatsapp',
        title: 'Cadastrar o WhatsApp',
        steps: [
          'Em **Contato & Mapa**, preencha **WhatsApp** só com números: 55, DDD e o número. Exemplo: 5527999990000.',
          'Clique em **Salvar Contato**.',
          'Abra o site, clique em um botão de WhatsApp e confira se a conversa certa abriu.',
        ],
        warning: 'Cada unidade tem o seu contato. Repita na loja e em cada estúdio.',
        target: 'contact',
      },
      {
        id: 'contato-mapa',
        title: 'Colocar o ponto certo no mapa',
        steps: [
          'No computador, abra o Google Maps e clique com o botão direito no local.',
          'Clique nos dois números que aparecem para copiar.',
          'Cole o primeiro em **Latitude** e o segundo em **Longitude**, com o sinal de menos.',
          'Clique em **Salvar Contato**.',
        ],
        target: 'contact',
      },
    ],
  },
  {
    id: 'aparencia',
    title: 'Aparência',
    summary: 'Textos principais, cor, logo e ícone.',
    topics: [
      {
        id: 'textos-cor',
        title: 'Mudar o título, os textos e a cor da unidade',
        intro: 'Em **Template & Acesso**, mude o que precisar e clique em **Salvar Template**.',
        points: [
          'O fundo do site é preto. Se a **Cor de Destaque** for preta ou cinza-escura, o site usa um tom claro no lugar.',
          'Outras cores muito escuras, como azul-marinho, são clareadas para o texto continuar legível.',
        ],
        target: 'template',
      },
      {
        id: 'logo',
        title: 'Trocar a logo e o ícone da aba',
        audience: 'super',
        intro: 'Em **Logo & Favicon**. A mudança vale para o site inteiro e é salva assim que você envia.',
        points: [
          'Logo: use PNG ou WebP com fundo transparente.',
          'Favicon, o ícone da aba do navegador: use uma imagem quadrada, com até 5 MB.',
          'Para desfazer, clique em **Remover e voltar ao padrão**.',
        ],
        target: 'brand',
      },
    ],
  },
  {
    id: 'radio',
    title: 'Rádio',
    summary: 'A música que toca em todas as páginas.',
    audience: 'super',
    topics: [
      {
        id: 'radio-ligar',
        title: 'Ligar ou desligar a rádio',
        intro:
          'Em **Rádio Global**, clique em **Colocar no Ar** ou **Tirar do Ar**. Fora do ar, o player some do site inteiro.',
        target: 'radio',
      },
      {
        id: 'radio-faixa',
        title: 'Adicionar músicas',
        steps: [
          'Em **Rádio Global**, clique em **Adicionar Novo**.',
          'Escolha a origem: arquivo de áudio, link do YouTube ou link do Spotify.',
          'Envie o arquivo ou cole o link, escreva o título e cadastre.',
        ],
        points: [
          'Arquivos: MP3, WAV, OGG ou AAC, com até 50 MB.',
          'Spotify: quem não está conectado na própria conta ouve só um trecho.',
          'YouTube: alguns vídeos não tocam fora do YouTube, por escolha do dono.',
        ],
        target: 'radio',
      },
    ],
  },
  {
    id: 'acessos',
    title: 'Acessos e unidades',
    summary: 'Senhas, pessoas com acesso e novas páginas.',
    topics: [
      {
        id: 'senha',
        title: 'Trocar a senha',
        steps: [
          'Em **Template & Acesso**, encontre a lista de usuários no fim da tela.',
          'Clique em **Editar** na conta.',
          'Digite a nova senha, com pelo menos 6 caracteres, e salve. Para trocar a sua própria, informe também a atual.',
        ],
        points: ['Use uma senha só para este painel e não compartilhe a mesma conta entre pessoas.'],
        target: 'template',
      },
      {
        id: 'usuario-novo',
        title: 'Dar acesso a outra pessoa',
        audience: 'super',
        steps: [
          'Escolha a unidade que a pessoa vai cuidar.',
          'Em **Template & Acesso**, clique em **Novo Usuário**.',
          'Preencha nome, email e uma senha inicial.',
        ],
        points: [
          'A pessoa vê e muda só essa unidade. Rádio, logo e criação de unidades continuam só com você.',
          'Para tirar o acesso, clique na lixeira na mesma lista.',
        ],
        target: 'template',
      },
      {
        id: 'unidade-nova',
        title: 'Criar uma nova unidade',
        audience: 'super',
        steps: [
          'No menu, clique em **Novo Template**.',
          'Preencha o nome e o título. O endereço da página é criado a partir do nome se você deixar em branco.',
          'Escolha as ferramentas e, se quiser, crie o acesso da pessoa responsável.',
          'Clique em **Criar Template**.',
        ],
      },
      {
        id: 'unidade-esconder',
        title: 'Esconder ou excluir uma unidade',
        audience: 'super',
        points: [
          'Esconder: em **Template & Acesso**, desmarque **Template ativo** e salve. Tudo fica guardado.',
          'Excluir: clique em **Excluir Unidade**, no topo. A loja e a unidade padrão não podem ser excluídas.',
        ],
        warning: 'Excluir apaga para sempre os conteúdos, as fotos e os acessos da unidade.',
        target: 'template',
      },
    ],
  },
  {
    id: 'problemas',
    title: 'Algo deu errado?',
    summary: 'Os problemas mais comuns e como resolver.',
    topics: [
      {
        id: 'nao-aparece',
        title: 'Cadastrei, mas não aparece no site',
        points: [
          'Recarregue a página do site.',
          'Veja se o item está como **Ativo**.',
          'Confira se você cadastrou na unidade certa.',
          'No estúdio, veja em **Seções & Fundos** se aquela parte da página está ligada.',
        ],
      },
      {
        id: 'foto-recusada',
        title: 'A foto não envia',
        points: [
          'Confira o formato: JPG, PNG, WebP ou GIF.',
          'Confira o tamanho: até 10 MB.',
          'Em produtos, a foto não pode ter uma pessoa vestindo a peça.',
        ],
      },
      {
        id: 'pedido-pausado',
        title: 'A loja diz que os pedidos estão pausados',
        audience: 'store',
        intro:
          'Falta o WhatsApp da loja. Escolha a **Loja Underground**, abra **Contato & Mapa**, preencha o número e salve.',
        target: 'contact',
      },
      {
        id: 'camiseta-demo',
        title: 'A loja mostra uma camiseta que não é minha',
        audience: 'store',
        intro:
          'É a peça de demonstração. Ela aparece quando não há nenhum produto ativo e some quando você cadastra o primeiro.',
        target: 'products',
      },
      {
        id: 'saiu-sozinho',
        title: 'O painel parou de salvar ou de mostrar os dados',
        intro:
          'Seu acesso pode ter vencido. Clique em **Sair**, entre de novo e repita a mudança. Se continuar, anote a mensagem da tela e chame o suporte técnico.',
      },
      {
        id: 'esqueci-senha',
        title: 'Esqueci minha senha',
        intro:
          'Não existe recuperação por email. Peça ao administrador geral para definir uma nova em **Template & Acesso**. Se a conta for a do administrador geral, chame o suporte técnico.',
      },
    ],
  },
];
