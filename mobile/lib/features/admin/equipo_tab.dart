import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../../state/app_state.dart';

class EquipoTab extends StatelessWidget {
  const EquipoTab({super.key});

  Future<void> _openNewWorker(BuildContext context, AppState app) async {
    final nomCtrl = TextEditingController();
    final docCtrl = TextEditingController();
    final cargoCtrl = TextEditingController(text: 'Barbero / Estilista');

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
            const Text('Nuevo trabajador', style: TextStyle(fontSize: 20, fontWeight: FontWeight.w800)),
            const SizedBox(height: 12),
            TextField(controller: nomCtrl, decoration: const InputDecoration(labelText: 'Nombre completo *')),
            const SizedBox(height: 10),
            TextField(
              controller: docCtrl,
              keyboardType: TextInputType.number,
              decoration: const InputDecoration(labelText: 'Número de documento (CC) *'),
            ),
            const SizedBox(height: 10),
            TextField(controller: cargoCtrl, decoration: const InputDecoration(labelText: 'Cargo')),
            const SizedBox(height: 16),
            FilledButton(
              onPressed: () async {
                if (nomCtrl.text.trim().isEmpty || docCtrl.text.trim().isEmpty) return;
                await app.addEspecialista({
                  'id': 'esp-${DateTime.now().millisecondsSinceEpoch}',
                  'nombre': nomCtrl.text.trim(),
                  'tipoDoc': 'CC',
                  'numDoc': docCtrl.text.trim(),
                  'cargo': cargoCtrl.text.trim(),
                  'activo': true,
                });
                if (ctx.mounted) Navigator.pop(ctx);
              },
              child: const Text('Guardar trabajador'),
            ),
          ],
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final app = context.watch<AppState>();
    final hoy = AppState.todayIso();
    final list = app.especialistas;

    return Scaffold(
      floatingActionButton: FloatingActionButton.extended(
        onPressed: () => _openNewWorker(context, app),
        icon: const Icon(Icons.person_add),
        label: const Text('Trabajador'),
      ),
      body: RefreshIndicator(
        onRefresh: app.refreshAdminFromCloud,
        child: ListView(
          padding: const EdgeInsets.fromLTRB(16, 12, 16, 90),
          children: [
            if (list.isEmpty)
              const Card(
                child: Padding(
                  padding: EdgeInsets.all(24),
                  child: Text('Aún no tienes trabajadores registrados.', textAlign: TextAlign.center),
                ),
              )
            else
              ...list.map((e) {
                final nom = e['nombre']?.toString() ?? 'Trabajador';
                final citasHoy = app.citas.where((c) =>
                    c['fecha'] == hoy &&
                    c['especialista']?.toString().toLowerCase() == nom.toLowerCase() &&
                    c['estado'] != 'cancelada').length;
                return Card(
                  margin: const EdgeInsets.only(bottom: 8),
                  child: ListTile(
                    leading: CircleAvatar(child: Text(nom.isNotEmpty ? nom[0].toUpperCase() : 'T')),
                    title: Text(nom, style: const TextStyle(fontWeight: FontWeight.w700)),
                    subtitle: Text('${e['cargo'] ?? 'Trabajador'} · Doc: ${e['numDoc'] ?? '—'}'),
                    trailing: Chip(label: Text('$citasHoy hoy')),
                  ),
                );
              }),
          ],
        ),
      ),
    );
  }
}
