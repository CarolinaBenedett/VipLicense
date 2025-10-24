class SistemaLicencas {
    constructor() {
        this.database = null;
        this.usuarioEditando = null;
        this.planoEditando = null;
        this.init();
    }

    async init() {
        await this.carregarDados();
        this.configurarEventos();
        this.atualizarDashboard();
        this.carregarUsuarios();
        this.verificarAlertas();
        this.carregarPlanosNoSelect();
        
        // Sincronizar a cada 10 segundos
        setInterval(async () => {
            await this.carregarDados();
            this.carregarUsuarios();
            this.atualizarDashboard();
        }, 10000);
    }

    async carregarDados() {
        try {
            const response = await fetch('database.json');
            if (!response.ok) throw new Error('Erro ao carregar database');
            
            this.database = await response.json();
            
            // Garantir estruturas
            if (!this.database.planos) {
                this.database.planos = {
                    "VIP Basic": { valor: 197.00, dias_validade: 30, trial: 0 },
                    "VIP Gold": { valor: 297.00, dias_validade: 30, trial: 0 },
                    "VIP Platinum": { valor: 497.00, dias_validade: 30, trial: 0 },
                    "VIP Trial": { valor: 0.00, dias_validade: 7, trial: 7 }
                };
            }
            
            if (!this.database.configuracoes) {
                this.database.configuracoes = {
                    dias_alerta_expiracao: 7,
                    dias_alerta_cobranca: 3,
                    telefones_trial: {}
                };
            }
            
        } catch (error) {
            console.error('Erro ao carregar dados:', error);
            // Database padrão se não conseguir carregar
            this.database = {
                version: "2.3",
                usuarios: {},
                planos: {
                    "VIP Basic": { valor: 197.00, dias_validade: 30, trial: 0 },
                    "VIP Gold": { valor: 297.00, dias_validade: 30, trial: 0 },
                    "VIP Platinum": { valor: 497.00, dias_validade: 30, trial: 0 },
                    "VIP Trial": { valor: 0.00, dias_validade: 7, trial: 7 }
                },
                configuracoes: {
                    dias_alerta_expiracao: 7,
                    dias_alerta_cobranca: 3,
                    telefones_trial: {}
                }
            };
        }
    }

    async salvarDados() {
        try {
            // No GitHub Pages não podemos salvar no arquivo diretamente
            // Mas podemos gerar download do database atualizado
            this.gerarBackupCompleto();
            
            // Mostrar instruções para atualizar manualmente no GitHub
            this.mostrarInstrucoesAtualizacao();
            
            return true;
        } catch (e) {
            console.error('Erro ao salvar dados:', e);
            return false;
        }
    }

    mostrarInstrucoesAtualizacao() {
        const databaseAtual = JSON.stringify(this.database, null, 2);
        const mensagem = `📋 ATUALIZAR DATABASE NO GITHUB:\n\n1. Copie o JSON abaixo\n2. Vá no seu repositório GitHub\n3. Edite o arquivo database.json\n4. Cole este conteúdo\n5. Faça commit das alterações\n\n${databaseAtual}`;
        
        alert(mensagem);
        
        // Também copiar para área de transferência
        navigator.clipboard.writeText(databaseAtual).then(() => {
            console.log('Database copiado para área de transferência');
        });
    }

    // ... (MANTENHA TODOS OS OUTROS MÉTODOS EXISTENTES)
    // OS MÉTODOS carregarPlanosNoSelect, configurarEventos, etc. PERMANECEM IGUAIS

    async salvarUsuario(e) {
        e.preventDefault();
        
        const formData = new FormData(e.target);
        const codigoPais = formData.get('pais');
        const telefone = formData.get('telefone');
        const plano = formData.get('plano');
        
        const telefoneLimpo = telefone.replace(/\D/g, '');
        const token = `${codigoPais}${telefoneLimpo}`;
        
        const usuario = {
            nome: formData.get('nome'),
            pais: codigoPais,
            telefone: telefoneLimpo,
            token: token,
            email: formData.get('email'),
            plano: plano,
            data_ativacao: formData.get('data_ativacao'),
            data_expiracao: formData.get('data_expiracao'),
            valor_mensal: parseFloat(formData.get('valor_mensal')),
            status: 'ativo',
            historico_pagamentos: []
        };

        if (telefoneLimpo.length < 8) {
            alert('❌ Telefone inválido! Digite um número válido.');
            return;
        }

        const infoPlano = this.database.planos[plano];
        if (infoPlano && infoPlano.trial > 0) {
            const jaUsouTrial = this.database.configuracoes.telefones_trial[telefoneLimpo];
            if (jaUsouTrial && !confirm(`⚠️ Este telefone já usou trial anteriormente em ${new Date(jaUsouTrial.data).toLocaleDateString('pt-BR')}. Deseja permitir novo trial?`)) {
                return;
            }
            
            this.database.configuracoes.telefones_trial[telefoneLimpo] = {
                data: new Date().toISOString(),
                usuario: usuario.nome,
                plano: plano
            };
        }

        if (this.usuarioEditando) {
            usuario.status = this.usuarioEditando.status;
            usuario.historico_pagamentos = this.usuarioEditando.historico_pagamentos;
            
            if (token !== this.usuarioEditando.token) {
                delete this.database.usuarios[this.usuarioEditando.token];
            }
            
            this.database.usuarios[token] = usuario;
        } else {
            if (this.database.usuarios[token]) {
                alert('❌ Já existe um usuário com este telefone!');
                return;
            }
            usuario.historico_pagamentos.push({
                data: usuario.data_ativacao,
                valor: usuario.valor_mensal,
                status: 'pago'
            });
            this.database.usuarios[token] = usuario;
        }

        if (await this.salvarDados()) {
            this.carregarUsuarios();
            this.atualizarDashboard();
            this.fecharModal();
            
            this.mostrarNotificacao(
                this.usuarioEditando ? 'Usuário atualizado com sucesso!' : 'Usuário criado com sucesso!',
                'success'
            );
        } else {
            alert('❌ Erro ao salvar dados!');
        }
    }

    // ... (MANTENHA TODOS OS OUTROS MÉTODOS)
}

let sistema;
document.addEventListener('DOMContentLoaded', () => {
    sistema = new SistemaLicencas();
});