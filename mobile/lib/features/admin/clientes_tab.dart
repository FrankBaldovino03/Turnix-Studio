import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../../state/app_state.dart';

class ClientesTab extends StatefulWidget {
  const ClientesTab({super.key});

  @override
  State<ClientesTab> createState() => _ClientesTabState();
}

class _ClientesTabState extends State<ClientesTab> {
  String _query = '';

  Future<void> _openNewCliente(AppState app) async {
    final nomCtrl = TextEditingController();
    final telCtrl = TextEditingController();
    final emailCtrl = TextEditingController();

    await showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      showDragHandle: true,
      builder: (ctx) => Padding(
        padding: EdgeInsets.fromLTRB(20, 8, 20, MediaQuery.of(ctx).viewInsets.bottom + 24),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            const Text('Nuevo cliente', style: TextStyle(fontSize: 20, fontWeight: FontWeight.w800)),
            const SizedBox(height: 12),
            TextField(controller: nomCtrl, decoration: const InputDecoration(labelText: 'Nombre completo *')),
            const SizedBox(height: 10),
            TextField(
              controller: telCtrl,
              keyboardType: TextInputType.phone,
              decoration: const InputDecoration(labelText: 'WhatsApp (+57)'),
            ),
            const SizedBox(height: 10),
            TextField(
              controller: emailCtrl,
              keyboardType: TextInputType.emailAddress,
              decoration: const InputDecoration(labelText: 'Correo electrónico'),
            ),
            const SizedBox(height: 16),
            FilledButton(
              onPressed: () async {
                if (nomCtrl.text.trim().isEmpty) return;
                await app.addCliente({
                  'id': 'cl-${DateTime.now().millisecondsSinceEpoch}',
                  'nombre': nomCtrl.text.trim(),
                  'telefono': telCtrl.text.trim(),
                  'email': emailCtrl.text.trim(),
                });
                if (ctx.mounted) Navigator.pop(ctx);
              },
              child: const Text('Guardar cliente'),
            ),
          ],
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final app = context.watch<AppState>();
    final q = _query.trim().toLowerCase();
    final list = app.clientes.where((c) {
      if (q.isEmpty) return true;
      return '${c['nombre'] ?? ''} ${c['telefono'] ?? ''} ${c['email'] ?? ''}'
          .toLowerCase()
          .contains(q);
    }).toList();

    return Scaffold(
      floatingActionButton: FloatingActionButton.extended(
        onPressed: () => _openNewCliente(app),
        icon: const Icon(Icons.person_add_alt_1),
        label: const Text('Cliente'),
      ),
      body: RefreshIndicator(
        onRefresh: app.refreshAdminFromCloud,
        child: ListView(
          padding: const EdgeInsets.fromLTRB(16, 12, 16, 90),
          children: [
            TextField(
              onChanged: (v) => setState(() => _query = v),
              decoration: const InputDecoration(
                hintText: 'Buscar cliente por nombre o teléfono...',
                prefixIcon: Icon(Icons.search),
              ),
            ),
            const SizedBox(height: 12),
            if (list.isEmpty)
              const Card(
                child: Padding(
                  padding: EdgeInsets.all(24),
                  child: Text('No hay clientes registrados aún.', textAlign: TextAlign.center),
                ),
              )
            else
              ...list.map((c) {
                final nombre = c['nombre']?.toString() ?? 'Cliente';
                return Card(
                  margin: const EdgeInsets.only(bottom: 8),
                  child: ListTile(
                    leading: CircleAvatar(
                      child: Text(nombre.isNotEmpty ? nombre[0].toUpperCase() : 'C'),
                    ),
                    title: Text(nombre, style: const TextStyle(fontWeight: FontWeight.w700)),
                    subtitle: Text(
                      [c['telefono'], c['email']]
                          .where((x) => x != null && x.toString().isNotEmpty)
                          .join(' · '),
                    ),
                  ),
                );
              }),
          ],
        ),
      ),
    );
  }
}
